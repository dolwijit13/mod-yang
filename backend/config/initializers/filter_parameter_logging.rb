Rails.application.config.filter_parameters += [
  :passw, :email, :secret, :token, :id_token, :token_digest, :nonce,
  :code, :code_verifier, :authorization, :cookie, :csrf_token,
  :p256dh, :p256dh_key, :auth, :auth_key, :x_cron_secret, :cron_secret,
  :_key, :crypt, :salt, :certificate, :otp, :ssn, :cvv, :cvc
]
