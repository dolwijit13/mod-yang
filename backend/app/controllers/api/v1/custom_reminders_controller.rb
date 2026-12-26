# frozen_string_literal: true

module Api
  module V1
    class CustomRemindersController < ApplicationController
      before_action :set_reminder, only: %i[update destroy]

      def index
        today = local_today
        Alerts::SyncDueCustomRemindersService.call(user: current_user, local_today: today)
        reminders = current_user.custom_reminders.ordered_for_list.to_a

        render json: {
          reminders: reminders.map { |r| r.as_json_payload(reference_date: today) },
          meta: {
            active_count: reminders.count(&:active?),
            due_count: reminders.count { |r| r.due_on?(today) },
            total_count: reminders.size
          }
        }, status: :ok
      end

      def create
        today = local_today
        attrs = normalized_attrs
        reminder = nil
        task = nil

        ActiveRecord::Base.transaction do
          reminder = current_user.custom_reminders.create!(attrs)
          task = Alerts::SyncCustomReminderTaskService.call(reminder, local_today: today)
        end

        render json: {
          reminder: reminder.as_json_payload(reference_date: today),
          task: task&.as_json_payload(reminder: reminder, reference_date: today)
        }, status: :created
      end

      def update
        today = local_today
        attrs = normalized_attrs(require_date: false)
        task = nil

        ActiveRecord::Base.transaction do
          @reminder.with_lock do
            @reminder.update!(attrs)
            task = Alerts::SyncCustomReminderTaskService.call(@reminder, local_today: today)
          end
        end

        render json: {
          reminder: @reminder.as_json_payload(reference_date: today),
          task: task&.as_json_payload(reminder: @reminder, reference_date: today)
        }, status: :ok
      end

      def destroy
        ActiveRecord::Base.transaction do
          AlertTask.pending.where(
            user_id: current_user.id,
            source_type: "custom_reminder",
            source_id: @reminder.id
          ).update_all(status: "dismissed", resolved_at: Time.current, updated_at: Time.current)
          @reminder.destroy!
        end

        render json: { status: "deleted" }, status: :ok
      end

      private

      def set_reminder
        @reminder = current_user.custom_reminders.find(params[:id])
      end

      def local_today
        Time.current.in_time_zone(current_user.timezone).to_date
      end

      def reminder_params
        params.require(:custom_reminder).permit(
          :title,
          :note,
          :recurrence,
          :next_due_date,
          :lead_days,
          :active
        )
      end

      def normalized_attrs(require_date: true)
        attrs = reminder_params.to_h
        if attrs.key?("next_due_date") || require_date
          attrs["next_due_date"] = parse_due_date(attrs["next_due_date"])
        end
        attrs
      end

      def parse_due_date(raw_value)
        raw_str = raw_value.to_s.strip
        raise Stock::Errors::ValidationError, "วันที่ครบกำหนดไม่ถูกต้อง" if raw_str.blank?

        Date.iso8601(raw_str)
      rescue ArgumentError
        raise Stock::Errors::ValidationError, "วันที่ครบกำหนดไม่ถูกต้อง"
      end
    end
  end
end
