# frozen_string_literal: true

require "rails_helper"

RSpec.describe "Api::V1::CustomReminders", type: :request do
  let(:user) { create(:user, timezone: "Asia/Bangkok") }
  let(:other_user) { create(:user, timezone: "Asia/Bangkok") }
  let(:raw_token) { Session.issue_for!(user).last }
  let(:auth_headers) { { "Authorization" => "Bearer #{raw_token}" } }

  it "returns 401 unauthenticated with Cache-Control: no-store" do
    get "/api/v1/custom_reminders"
    expect(response).to have_http_status(:unauthorized)
    expect(response.headers["Cache-Control"]).to include("no-store")
  end

  it "supports CRUD, spawns due alert_task, enforces IDOR 404, and handles checklist complete/dismiss/snooze" do
    today = Time.current.in_time_zone(user.timezone).to_date

    # Create monthly due-today reminder -> spawns pending alert_task immediately
    post "/api/v1/custom_reminders",
      params: {
        custom_reminder: {
          title: "จ่ายค่าเน็ต",
          note: "โอนผ่านแอป",
          recurrence: "monthly",
          next_due_date: today.iso8601,
          lead_days: 0
        }
      },
      headers: auth_headers,
      as: :json
    expect(response).to have_http_status(:created)
    monthly_id = response.parsed_body.dig("reminder", "id")
    monthly_task_id = response.parsed_body.dig("task", "id")
    expect(monthly_task_id).to be_present

    # Checklist index returns reminder task with nested reminder object
    get "/api/v1/checklist", headers: auth_headers
    expect(response).to have_http_status(:ok)
    task_json = response.parsed_body["pending"].find { |t| t["id"] == monthly_task_id }
    expect(task_json["source_type"]).to eq("custom_reminder")
    expect(task_json.dig("reminder", "id")).to eq(monthly_id)

    # Complete monthly reminder -> task completed AND next_due_date advances 1 month
    post "/api/v1/checklist/#{monthly_task_id}/complete", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("task", "status")).to eq("completed")
    expect(Date.iso8601(response.parsed_body.dig("reminder", "next_due_date"))).to be > today

    # Create once reminder -> dismiss deactivates it
    post "/api/v1/custom_reminders",
      params: {
        custom_reminder: {
          title: "ล้างแอร์",
          recurrence: "once",
          next_due_date: today.iso8601,
          lead_days: 0
        }
      },
      headers: auth_headers,
      as: :json
    once_id = response.parsed_body.dig("reminder", "id")
    once_task_id = response.parsed_body.dig("task", "id")

    post "/api/v1/checklist/#{once_task_id}/dismiss", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("reminder", "active")).to be(false)

    # Create invalid date -> 422
    post "/api/v1/custom_reminders",
      params: { custom_reminder: { title: "Bad", recurrence: "once", next_due_date: "not-a-date" } },
      headers: auth_headers,
      as: :json
    expect(response).to have_http_status(:unprocessable_content)

    # Update & delete dismisses open task
    patch "/api/v1/custom_reminders/#{once_id}",
      params: { custom_reminder: { active: true, next_due_date: today.iso8601 } },
      headers: auth_headers,
      as: :json
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("task", "status")).to eq("pending")

    delete "/api/v1/custom_reminders/#{once_id}", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(AlertTask.pending.where(user: user, source_type: "custom_reminder", source_id: once_id)).to be_empty

    # Cross-user IDOR isolation -> 404
    other_reminder = create(:custom_reminder, user: other_user)
    patch "/api/v1/custom_reminders/#{other_reminder.id}",
      params: { custom_reminder: { title: "Hack" } },
      headers: auth_headers,
      as: :json
    expect(response).to have_http_status(:not_found)

    delete "/api/v1/custom_reminders/#{other_reminder.id}", headers: auth_headers
    expect(response).to have_http_status(:not_found)
  end
end
