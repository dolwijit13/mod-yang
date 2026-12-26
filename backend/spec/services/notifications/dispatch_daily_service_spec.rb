# frozen_string_literal: true

require "rails_helper"

RSpec.describe "Alerts & Daily Web Push Dispatch" do
  let(:user) { create(:user, timezone: "Asia/Bangkok") }

  before do
    allow(Notifications::WebPushClient).to receive(:configured?).and_return(true)
  end

  describe "TC_05 & TC_08: low-stock unique pending task & auto-complete on restock" do
    it "keeps strictly 1 pending alert_task across repeated low-stock transitions and completes on restock" do
      item = create(:item, user: user, name: "ทิชชู่", base_unit: "ม้วน", current_stock: 4, min_stock: 2)

      # Drop from 4 -> 2 (hits threshold)
      Stock::RecordStockOutService.call(item: item, user: user, params: { input_qty: 2 })
      expect(AlertTask.pending.where(user: user, source_type: "low_stock", source_id: item.id).count).to eq(1)

      # Drop from 2 -> 1 (still low, must remain strictly 1 pending task)
      Stock::RecordStockOutService.call(item: item, user: user, params: { input_qty: 1 })
      expect(AlertTask.pending.where(user: user, source_type: "low_stock", source_id: item.id).count).to eq(1)

      # Partial unique index enforces uniqueness at DB level too
      expect {
        AlertTask.create!(
          user: user,
          source_type: "low_stock",
          source_id: item.id,
          title: "dup",
          status: "pending"
        )
      }.to raise_error(ActiveRecord::RecordNotUnique)

      # Restock above min_stock (1 + 3 = 4 > 2) -> auto-completes task
      Stock::RecordStockInService.call(item: item, user: user, params: { input_qty: 3, price_status: "unknown" })
      expect(AlertTask.pending.where(user: user, source_type: "low_stock", source_id: item.id).count).to eq(0)
      expect(AlertTask.where(user: user, source_type: "low_stock", source_id: item.id).first.status).to eq("completed")
    end
  end

  describe "TC_06, TC_07, TC_09, TC_10: daily grouped push, nagging loop, snooze & 410 cleanup" do
    it "sends 1 grouped push, skips duplicate same-day run, and re-notifies next day with notify_count + 1" do
      sub = create(:push_subscription, user: user)
      t1 = create(:alert_task, user: user, source_id: 101, title: "ซื้อ ทิชชู่")
      t2 = create(:alert_task, user: user, source_id: 102, title: "ซื้อ สบู่")
      t3 = create(:alert_task, user: user, source_id: 103, title: "ซื้อ แชมพู")

      sent_payloads = []
      allow(Notifications::WebPushClient).to receive(:deliver) do |args|
        sent_payloads << args[:payload]
      end

      day1 = Time.find_zone("Asia/Bangkok").parse("2026-12-26 09:00:00")
      res1 = Notifications::DispatchDailyService.call(now: day1)
      expect(res1[:sent]).to eq(1)
      expect(sent_payloads.size).to eq(1)
      expect(sent_payloads.first[:title]).to eq("ของใกล้หมด 3 รายการ")
      expect(sent_payloads.first[:url]).to eq("/checklist")
      expect(t1.reload.notify_count).to eq(1)
      expect(t2.reload.notify_count).to eq(1)
      expect(t3.reload.notify_count).to eq(1)

      # Re-run same day -> idempotent skip
      res_dup = Notifications::DispatchDailyService.call(now: day1 + 2.hours)
      expect(res_dup[:sent]).to eq(0)
      expect(res_dup[:skipped]).to eq(1)
      expect(sent_payloads.size).to eq(1)

      # Snooze t3 for 3 days -> day 2 should notify only t1 & t2
      t3.update!(snoozed_until: day1.to_date + 3.days)

      # Next day -> re-notifies unchecked tasks with "เตือนซ้ำ" and notify_count == 2
      day2 = day1 + 1.day
      res2 = Notifications::DispatchDailyService.call(now: day2)
      expect(res2[:sent]).to eq(1)
      expect(sent_payloads.last[:title]).to eq("เตือนซ้ำ: ยังเหลือ 2 รายการต้องซื้อ")
      expect(t1.reload.notify_count).to eq(2)
      expect(t2.reload.notify_count).to eq(2)
      expect(t3.reload.notify_count).to eq(1)

      # Day 4 -> snooze expired, t3 is back in dispatch
      day4 = day1 + 3.days
      res4 = Notifications::DispatchDailyService.call(now: day4)
      expect(res4[:sent]).to eq(1)
      expect(t3.reload.notify_count).to eq(2)
      expect(sub.reload).to be_present
    end

    it "TC_10: removes expired 410 subscription without aborting remaining active devices" do
      expired_sub = create(:push_subscription, user: user, endpoint: "https://fcm.googleapis.com/fcm/send/expired")
      active_sub = create(:push_subscription, user: user, endpoint: "https://fcm.googleapis.com/fcm/send/active")
      task = create(:alert_task, user: user, source_id: 201, title: "ซื้อ ผงซักฟอก")

      allow(Notifications::WebPushClient).to receive(:deliver) do |args|
        if args[:subscription].id == expired_sub.id
          raise Notifications::WebPushClient::SubscriptionExpiredError, "410 Gone"
        end
      end

      res = Notifications::DispatchDailyService.call(now: Time.find_zone("Asia/Bangkok").parse("2026-12-26 09:00:00"))
      expect(res[:sent]).to eq(1)
      expect(res[:expired_removed]).to eq(1)
      expect(PushSubscription.exists?(expired_sub.id)).to be(false)
      expect(PushSubscription.exists?(active_sub.id)).to be(true)
      expect(task.reload.notify_count).to eq(1)
    end
  end

  describe "TC_12: Custom Reminder compatibility with grouped push & daily re-notify" do
    it "spawns alert_task for due custom_reminder and groups it with low_stock alerts" do
      create(:push_subscription, user: user)
      day1 = Time.find_zone("Asia/Bangkok").parse("2026-12-27 09:00:00")
      local_today = day1.to_date

      reminder = create(:custom_reminder,
        user: user,
        title: "จ่ายค่าบัตรเครดิต",
        recurrence: "monthly",
        next_due_date: local_today + 2.days,
        lead_days: 2)
      create(:alert_task, user: user, source_type: "low_stock", source_id: 301, title: "ซื้อ สบู่")

      sent_payloads = []
      allow(Notifications::WebPushClient).to receive(:deliver) do |args|
        sent_payloads << args[:payload]
      end

      res1 = Notifications::DispatchDailyService.call(now: day1)
      expect(res1[:sent]).to eq(1)
      expect(sent_payloads.last[:title]).to eq("รายการต้องจัดการ 2 รายการ")
      expect(sent_payloads.last[:body]).to include("จ่ายค่าบัตรเครดิต", "สบู่")

      task = AlertTask.find_by!(user: user, source_type: "custom_reminder", source_id: reminder.id, status: "pending")
      expect(task.notify_count).to eq(1)

      # Next day without resolving -> re-notifies both with mixed repeat title
      res2 = Notifications::DispatchDailyService.call(now: day1 + 1.day)
      expect(res2[:sent]).to eq(1)
      expect(sent_payloads.last[:title]).to eq("เตือนซ้ำ: ยังเหลือ 2 รายการต้องจัดการ")
      expect(task.reload.notify_count).to eq(2)
    end
  end
end
