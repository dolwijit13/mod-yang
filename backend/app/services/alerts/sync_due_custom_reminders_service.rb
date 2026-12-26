# frozen_string_literal: true

module Alerts
  class SyncDueCustomRemindersService
    def self.call(user:, local_today:)
      user.custom_reminders.due_on(local_today).find_each do |reminder|
        SyncCustomReminderTaskService.call(reminder, local_today: local_today)
      end
    end
  end
end
