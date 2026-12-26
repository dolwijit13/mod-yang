# frozen_string_literal: true

module Stock
  module Errors
    class ValidationError < StandardError
      attr_reader :code

      def initialize(message, code: "validation_error")
        super(message)
        @code = code
      end
    end
  end
end
