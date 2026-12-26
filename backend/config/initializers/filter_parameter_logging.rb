Rails.application.config.filter_parameters += [
  :passw, :email, :secret, :token, :id_token, :token_digest, :nonce,
  :code, :code_verifier, :authorization, :cookie, :csrf_token,
  :_key, :crypt, :salt, :certificate, :otp, :ssn, :cvv, :cvc
]
