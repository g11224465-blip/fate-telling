# 把「命盤」放上 GitHub Pages（逐步教學）

不需要會寫程式，照著做大約 5–10 分鐘。完成後你會得到一個公開網址，任何人打開都能用；**每個訪客的出生資料只存在他自己的瀏覽器**，不會傳到你的 GitHub。

## 事前準備

1. 一個 GitHub 帳號（沒有的話到 <https://github.com> 註冊，免費）。
2. 本資料夾的檔案：`index.html`、`styles.css`、`app.js`、`README.md`、`LICENSE`、`.gitignore`、`GITHUB-PAGES.md`。
   - 如果你拿到的是 `mingpan-open-source.zip`，先解壓縮，確認裡面直接就是這些檔案（不是又包一層資料夾）。

## 步驟一：建立 repo（倉庫）

1. 登入 GitHub，點右上角 **＋ → New repository**。
2. **Repository name** 填一個英文名稱，例如 `mingpan`（這會成為網址的一部分）。
3. 選 **Public**（公開）。GitHub Pages 免費版需要公開 repo。
4. 其他選項不用勾，直接按 **Create repository**。

## 步驟二：上傳檔案

1. 在新建好的 repo 頁面，點 **uploading an existing file** 連結（或 **Add file → Upload files**）。
2. 把上面 7 個檔案全部拖進上傳區（或點 **choose your files** 選取）。
   - 重要：`index.html` 必須在 repo 的最上層（根目錄），不要放在子資料夾裡。
   - `.gitignore` 是隱藏檔案，拖曳時可能看不到；漏傳也沒關係，不影響網站運作。
3. 下方 **Commit changes** 欄位可留預設，按綠色 **Commit changes** 按鈕。

## 步驟三：開啟 GitHub Pages

1. 在 repo 頁面上方點 **Settings**（設定）。
2. 左側選單點 **Pages**。
3. **Build and deployment → Source** 選 **Deploy from a branch**。
4. **Branch** 選 `main`，資料夾選 `/ (root)`，按 **Save**。
5. 等 1–2 分鐘，重新整理這個 Pages 設定頁，上方會出現你的網站網址：
   `https://<你的 GitHub 帳號>.github.io/mingpan/`
6. 點開網址，看到「命盤」頁面就成功了。可以把網址分享給朋友。

## 之後要更新怎麼辦？

- 改了檔案後，在 repo 頁面用 **Add file → Upload files** 重新上傳同名檔案覆蓋，或點進檔案按鉛筆圖示直接編輯。提交後等 1–2 分鐘，網站會自動更新。
- 2026-12-23 更新（解盤依據、時辰對照、驗證統計、合盤時間軸、ICS 匯出、真太陽時）：覆蓋 `app.js`、`styles.css`、`README.md`、`GITHUB-PAGES.md` 即可，`index.html` 未變；全部覆蓋也沒問題。
- 訪客的出生資料存在各自瀏覽器，更新網站不會影響他們的資料（除非改了儲存格式）。

## 常見問題

- **打開網址是 404**：通常是 Pages 還沒部署完（再等幾分鐘），或 `index.html` 不在根目錄。檢查 repo 最上層是否看得到 `index.html`。
- **頁面有出來但沒樣式／不能排盤**：確認 `styles.css` 與 `app.js` 也在根目錄，且檔名完全一致（小寫）。
- **資料不見了**：資料存在瀏覽器，清除瀏覽器網站資料、換裝置或用無痕模式都會看不到舊資料。請定期在「出生資料」頁匯出 JSON 備份。
- **可以放 API 金鑰嗎？** 絕對不要把任何 API 金鑰寫進檔案或上傳到 GitHub。AI 解盤的金鑰是每個使用者在自己瀏覽器裡填的，只存在他的分頁中。

## 隱私提醒

公開 repo 代表任何人都能看到原始碼（這是開源的目的），但**看不到任何人的出生資料**，因為資料從未上傳。請勿把自己匯出的 `mingpan-backup.json` 備份檔上傳到 repo。
