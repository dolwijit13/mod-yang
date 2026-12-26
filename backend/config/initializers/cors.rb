Rails.application.config.middleware.insert_before 0, Rack::Cors do
  allow do
    origins ENV.fetch("FRONTEND_ORIGIN", "http://localhost:3000")

    resource "/api/*",
      headers: %w[Authorization Content-Type X-CSRF-Token],
      methods: %i[get post patch delete options],
      credentials: false
  end
end
