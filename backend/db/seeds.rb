# frozen_string_literal: true

User.find_each do |user|
  Categories::SeedDefaultsService.call(user)
end
