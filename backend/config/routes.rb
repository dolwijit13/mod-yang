Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  namespace :api do
    namespace :v1 do
      get "health", to: "health#show"

      post "auth/google", to: "auth#google"
      post "auth/logout", to: "auth#logout"
      get "auth/me", to: "auth#me"

      resources :categories, only: %i[index create update destroy]

      resources :items, only: %i[index show create update destroy] do
        collection do
          get :suggest
        end

        member do
          post :stock_in
          post :stock_out
          post :adjust
        end

        resources :brands, only: %i[index], controller: "item_brands"
      end

      get "item_brands/:id/variants", to: "item_variants#index"

      resources :stock_transactions, only: %i[index] do
        member do
          post :undo
        end
      end

      get "checklist", to: "checklist#index"
      post "checklist/:id/complete", to: "checklist#complete"
      post "checklist/:id/snooze", to: "checklist#snooze"
      post "checklist/:id/dismiss", to: "checklist#dismiss"

      resources :custom_reminders, only: %i[index create update destroy]

      get "push/vapid_public_key", to: "push#vapid_public_key"
      get "push/subscriptions", to: "push#subscriptions"
      post "push/subscriptions", to: "push#create_subscription"
      delete "push/subscriptions", to: "push#destroy_subscription"
      post "push/test", to: "push#test"

      patch "settings", to: "settings#update"

      get "stats/monthly", to: "stats#monthly"
      get "stats/trends", to: "stats#trends"
      get "stats/insights", to: "stats#insights"
      get "stats/items/:id", to: "stats#item"

      namespace :internal do
        post "notifications/dispatch", to: "notifications#dispatch_daily"
      end
    end
  end
end
