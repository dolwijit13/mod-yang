# frozen_string_literal: true

require "rails_helper"

RSpec.describe "Stock Mutation Services" do
  let(:user) { create(:user) }

  describe "TC_01: Stock-In unit conversion" do
    it "converts packs into base units and calculates unit_price per base unit" do
      item = create(:item, :with_pack, user: user, current_stock: 2)

      result = Stock::RecordStockInService.call(
        item: item,
        user: user,
        params: {
          input_qty: 2,
          use_pack: true,
          price_status: "known",
          total_price: 180,
          note: "ซื้อตอนลดราคา"
        }
      )

      tx = result[:transaction]
      expect(result[:item].current_stock.to_f).to eq(14.0)
      expect(tx.input_qty.to_f).to eq(2.0)
      expect(tx.input_unit).to eq("แพ็ค")
      expect(tx.unit_multiplier.to_f).to eq(6.0)
      expect(tx.base_qty_delta.to_f).to eq(12.0)
      expect(tx.stock_after.to_f).to eq(14.0)
      expect(tx.total_price.to_f).to eq(180.0)
      expect(tx.unit_price.to_f).to eq(15.0)
      expect(tx.note).to eq("ซื้อตอนลดราคา")
    end
  end

  describe "TC_02: Price status unknown (N/A) vs free (0฿)" do
    let(:item) { create(:item, user: user, current_stock: 0) }

    it "stores NULL prices for unknown (N/A)" do
      result = Stock::RecordStockInService.call(
        item: item,
        user: user,
        params: { input_qty: 3, price_status: "unknown", total_price: 999 }
      )
      tx = result[:transaction]
      expect(tx.price_status).to eq("unknown")
      expect(tx.total_price).to be_nil
      expect(tx.unit_price).to be_nil
    end

    it "stores 0 for free items" do
      result = Stock::RecordStockInService.call(
        item: item,
        user: user,
        params: { input_qty: 1, price_status: "free", total_price: 99 }
      )
      tx = result[:transaction]
      expect(tx.price_status).to eq("free")
      expect(tx.total_price.to_f).to eq(0.0)
      expect(tx.unit_price.to_f).to eq(0.0)
    end
  end

  describe "TC_03: One-Tap -1 & Undo" do
    it "decrements stock by 1 and restores stock on undo" do
      item = create(:item, user: user, current_stock: 3)

      out_res = Stock::RecordStockOutService.call(item: item, user: user)
      expect(out_res[:item].current_stock.to_f).to eq(2.0)
      expect(out_res[:transaction].base_qty_delta.to_f).to eq(-1.0)
      expect(out_res[:transaction].price_status).to eq("not_applicable")

      undo_res = Stock::UndoTransactionService.call(transaction: out_res[:transaction], user: user)
      expect(undo_res[:item].current_stock.to_f).to eq(3.0)
      expect(undo_res[:transaction].undone_at).to be_present
    end

    it "floors consumption at current_stock when requested qty exceeds stock" do
      item = create(:item, user: user, current_stock: 2)
      out_res = Stock::RecordStockOutService.call(item: item, user: user, params: { input_qty: 5 })
      expect(out_res[:item].current_stock.to_f).to eq(0.0)
      expect(out_res[:transaction].base_qty_delta.to_f).to eq(-2.0)
    end

    it "rejects undoing a transaction that is not the latest active entry" do
      item = create(:item, user: user, current_stock: 5)
      first = Stock::RecordStockOutService.call(item: item, user: user)[:transaction]
      Stock::RecordStockOutService.call(item: item, user: user)

      expect {
        Stock::UndoTransactionService.call(transaction: first, user: user)
      }.to raise_error(Stock::Errors::ValidationError) { |e| expect(e.code).to eq("not_latest_transaction") }
    end
  end

  describe "TC_04: Concurrent double-tap -1 locking", use_transactional_fixtures: false do
    before do
      NotificationLog.delete_all
      PushSubscription.delete_all
      AlertTask.delete_all
      CustomReminder.delete_all
      StockTransaction.delete_all
      ItemVariant.delete_all
      ItemBrand.delete_all
      Item.delete_all
      Category.delete_all
      Session.delete_all
      User.delete_all
    end

    after do
      NotificationLog.delete_all
      PushSubscription.delete_all
      AlertTask.delete_all
      CustomReminder.delete_all
      StockTransaction.delete_all
      ItemVariant.delete_all
      ItemBrand.delete_all
      Item.delete_all
      Category.delete_all
      Session.delete_all
      User.delete_all
    end

    it "allows only one thread to consume the last unit without going negative" do
      owner = create(:user)
      item = create(:item, user: owner, current_stock: 1, min_stock: 1)

      results = []
      mutex = Mutex.new

      threads = 2.times.map do
        Thread.new do
          ActiveRecord::Base.connection_pool.with_connection do
            Stock::RecordStockOutService.call(item: Item.find(item.id), user: User.find(owner.id))
            mutex.synchronize { results << :ok }
          rescue Stock::Errors::ValidationError => e
            mutex.synchronize { results << e.code }
          end
        end
      end

      threads.each(&:join)

      expect(results).to contain_exactly(:ok, "out_of_stock")
      expect(item.reload.current_stock.to_f).to eq(0.0)
      expect(item.stock_transactions.where(tx_type: "out").count).to eq(1)
    end
  end

  describe "Stock adjustment" do
    it "records adjust entry without price fields" do
      item = create(:item, user: user, current_stock: 5)
      res = Stock::RecordAdjustService.call(item: item, user: user, params: { new_stock: 8, note: "นับใหม่" })
      expect(res[:item].current_stock.to_f).to eq(8.0)
      expect(res[:transaction].tx_type).to eq("adjust")
      expect(res[:transaction].base_qty_delta.to_f).to eq(3.0)
      expect(res[:transaction].price_status).to eq("not_applicable")
      expect(res[:transaction].total_price).to be_nil
    end
  end
end
