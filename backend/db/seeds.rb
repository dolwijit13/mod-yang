# frozen_string_literal: true

User.find_each do |user|
  Categories::SeedDefaultsService.call(user)
end

Item.active.find_each do |item|
  Alerts::SyncLowStockTaskService.call(item)
end
