threads_count = ENV.fetch("RAILS_MAX_THREADS", 3)
threads threads_count, threads_count

port_number = ENV.fetch("PORT", 3001)
is_production = ENV.fetch("RAILS_ENV", "development") == "production"
bind_host = ENV.fetch("BIND_HOST", is_production ? "0.0.0.0" : "127.0.0.1")
bind "tcp://#{bind_host}:#{port_number}"

plugin :tmp_restart

pidfile ENV["PIDFILE"] if ENV["PIDFILE"]
