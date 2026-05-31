# Minecraft Server Monitor & Controller

這是一個基於 Node.js 開發的伺服器監控與自動化管理工具。

## 專案緣起
本專案最初的構想是建立一套連接 TikTok 直播與 Minecraft 伺服器的互動系統。然而在開發過程中，我意識到對於運行伺服器的老舊電腦而言，**「穩定性」與「監控能力」才是最核心的需求**。因此，我將開發重心轉向伺服器參數的最佳化與自動化維運，致力於打造一個輕量、穩定且具備即時預警能力的伺服器監控系統。

## 核心功能

* **即時狀態監控**：透過輕量的 Web Dashboard，隨時檢視伺服器運作狀況（是否在線、線上人數、記憶體佔用、運行時間）。
* **Discord 警報系統**：當伺服器狀態異常（如 RCON 連線中斷）或有玩家進出時，自動透過 Discord Webhook 發送即時通知。
* **高穩定性架構**：
    * 針對網路波動加入 Axios 超時保護。
    * 具備完善的 `SIGINT` 安全退出機制，確保程式不會在異常關閉時卡死。
    * 自動化 RCON 重連邏輯，減少手動重啟伺服器的需求。
* **輕量化設計**：專為老舊硬體優化，資源佔用極低，確保將硬體資源留給 Minecraft 伺服器本身。

## 配置說明

請在專案根目錄建立 `.env` 檔案，並配置以下參數：

| 環境變數 | 說明 |
| :--- | :--- |
| `TIKTOK_USER` | TikTok 直播主的帳號名稱 |
| `RCON_HOST` | Minecraft 伺服器的 RCON 位址 |
| `RCON_PORT` | RCON 連接埠 (預設 25575) |
| `RCON_PASS` | RCON 連線密碼 |
| `DISCORD_WEBHOOK` | 用於接收通知的 Discord Webhook 網址 |
| `SERVER_PUBLIC_IP` | 伺服器的對外公開 IP 或網域名稱 |
| `DASHBOARD_URL` | 儀表板的存取網址 |

