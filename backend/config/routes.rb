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
        member do
          post :stock_in
          post :stock_out
          post :adjust
        end
      end

      resources :stock_transactions, only: %i[index] do
        member do
          post :undo
        end
      end
    end
  end
end
