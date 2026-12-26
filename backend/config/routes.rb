Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  namespace :api do
    namespace :v1 do
      get "health", to: "health#show"

      post "auth/google", to: "auth#google"
      post "auth/logout", to: "auth#logout"
      get "auth/me", to: "auth#me"
    end
  end
end
