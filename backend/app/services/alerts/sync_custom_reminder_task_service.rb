# frozen_string_literal: true

module Alerts
  class SyncCustomReminderTaskService
    def self.call(reminder, local_today:)
      new(reminder, local_today: local_today).call
    end

    def initialize(reminder, local_today:)
      @reminder = reminder
      @local_today = local_today
    end

    def call
      pending_task = AlertTask.find_by(
        user_id: @reminder.user_id,
        source_type: "custom_reminder",
        source_id: @reminder.id,
        status: "pending"
      )

      unless @reminder.due_on?(@local_today)
        if pending_task
          pending_task.update!(status: "dismissed", resolved_at: Time.current)
        end
        return nil
      end

      title = @reminder.title
      detail = build_detail

      if pending_task
        if pending_task.title != title || pending_task.detail != detail
          pending_task.update!(title: title, detail: detail)
        end
        return pending_task
      end

      AlertTask.create!(
        user_id: @reminder.user_id,
        source_type: "custom_reminder",
        source_id: @reminder.id,
        title: title,
        detail: detail,
        status: "pending"
      )
    rescue ActiveRecord::RecordNotUnique
      AlertTask.find_by(
        user_id: @reminder.user_id,
        source_type: "custom_reminder",
        source_id: @reminder.id,
        status: "pending"
      )
    end

    private

    def build_detail
      parts = [
        "ครบกำหนด #{@reminder.next_due_date.strftime("%d/%m/%Y")}",
        @reminder.recurrence_label
      ]
      parts << @reminder.note.truncate(120) if @reminder.note.present?
      parts.join(" · ")
    end
  end
end
