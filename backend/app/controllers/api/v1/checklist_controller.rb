# frozen_string_literal: true

module Api
  module V1
    class ChecklistController < ApplicationController
      before_action :set_task, only: %i[complete snooze dismiss]

      def index
        today = local_today
        Alerts::SyncDueCustomRemindersService.call(user: current_user, local_today: today)
        all_pending = current_user.alert_tasks.pending.ordered_for_checklist.to_a

        low_stock_ids = all_pending.select { |t| t.source_type == "low_stock" }.map(&:source_id)
        reminder_ids = all_pending.select { |t| t.source_type == "custom_reminder" }.map(&:source_id)
        items_by_id = current_user.items.includes(:category).where(id: low_stock_ids).index_by(&:id)
        reminders_by_id = current_user.custom_reminders.where(id: reminder_ids).index_by(&:id)

        pending_list = []
        snoozed_list = []

        all_pending.each do |task|
          item = task.source_type == "low_stock" ? items_by_id[task.source_id] : nil
          reminder = task.source_type == "custom_reminder" ? reminders_by_id[task.source_id] : nil
          payload = task.as_json_payload(item: item, reminder: reminder, reference_date: today)
          if task.snoozed?(today)
            snoozed_list << payload
          else
            pending_list << payload
          end
        end

        render json: {
          pending: pending_list,
          snoozed: snoozed_list,
          meta: {
            pending_count: pending_list.size,
            snoozed_count: snoozed_list.size,
            total_open: pending_list.size + snoozed_list.size
          }
        }, status: :ok
      end

      def complete
        today = local_today
        result = nil
        reminder = nil

        if params[:stock_in].present? && @task.source_type == "low_stock"
          item = current_user.items.find(@task.source_id)
          result = Stock::RecordStockInService.call(
            item: item,
            user: current_user,
            params: stock_in_params
          )
        end

        ActiveRecord::Base.transaction do
          @task.reload
          if @task.status == "pending"
            @task.update!(status: "completed", resolved_at: Time.current)
          end
          reminder = advance_custom_reminder_if_applicable(today)
        end

        payload = { task: @task.as_json_payload(reminder: reminder, reference_date: today) }
        payload[:reminder] = reminder.as_json_payload(reference_date: today) if reminder
        if result
          payload[:item] = result[:item].as_json_payload
          payload[:transaction] = result[:transaction].as_json_payload(undoable: true)
        end

        render json: payload, status: :ok
      end

      def snooze
        days = params[:days].to_i
        unless (1..30).include?(days)
          raise Stock::Errors::ValidationError, "จำนวนวันที่เลื่อนต้องอยู่ระหว่าง 1 ถึง 30 วัน"
        end

        today = local_today
        @task.update!(snoozed_until: today + days.days)
        render json: { task: @task.as_json_payload(reference_date: today) }, status: :ok
      end

      def dismiss
        today = local_today
        reminder = nil

        ActiveRecord::Base.transaction do
          @task.update!(status: "dismissed", resolved_at: Time.current)
          reminder = advance_custom_reminder_if_applicable(today)
        end

        payload = { task: @task.as_json_payload(reminder: reminder, reference_date: today) }
        payload[:reminder] = reminder.as_json_payload(reference_date: today) if reminder
        render json: payload, status: :ok
      end

      private

      def set_task
        @task = current_user.alert_tasks.find(params[:id])
      end

      def local_today
        Time.current.in_time_zone(current_user.timezone).to_date
      end

      def advance_custom_reminder_if_applicable(today)
        return nil unless @task.source_type == "custom_reminder"

        reminder = current_user.custom_reminders.find_by(id: @task.source_id)
        return nil unless reminder

        reminder.with_lock do
          reminder.advance_after!(today) if reminder.due_on?(today)
        end
        reminder
      end

      def stock_in_params
        params.require(:stock_in).permit(
          :input_qty, :use_pack, :input_unit, :unit_multiplier,
          :price_status, :total_price, :note, :occurred_at,
          :brand_id, :brand_name, :variant_id, :variant_name
        )
      end
    end
  end
end
