# YouTube Channel Video Collector

蒐集 YouTube 頻道「影片」分頁的所有公開長影片（不含 Shorts 與直播），輸出 UTF-8 CSV。

欄位：`video_id,title,publish_date,duration_sec,views,likes,comments,url`

- 數字一律為整數；抓不到的欄位留空，不猜測。
- 依發布日期由新到舊排序（頻道列表順序）。
- `publish_date` 以指定時區（預設 `Asia/Taipei`）計算，格式 `YYYY-MM-DD`。
- 結束時回報總筆數、留空欄位數與擷取時間。

## 安裝

```bash
pip install -r requirements.txt
```

## 使用

```bash
# 蒐集整個頻道
python collect_youtube_videos.py @helloiamhook -o helloiamhook_videos.csv

# 只測試最新 3 支
python collect_youtube_videos.py @helloiamhook --limit 3 -o test.csv

# 其他選項
python collect_youtube_videos.py https://www.youtube.com/@helloiamhook \
  --workers 4 --lang zh-TW --timezone Asia/Taipei -o videos.csv
```

## 注意

- 本工具只讀取公開影片的 metadata，不下載影片。
- 若 YouTube 回傳登入確認、年齡限制或限流，該支影片抓不到的欄位會留空並在 stderr 顯示警告。
- 請合理控制 `--workers`，避免對 YouTube 造成過大請求量。

## PWA（GitHub Pages）

`docs/` 是可安裝的 PWA，推到 GitHub 後由 `.github/workflows/pages.yml` 自動部署到 GitHub Pages，
固定連結格式為 `https://<你的 GitHub 帳號>.github.io/youtube-channel-collector/`。

首次部署前，到 repo 的 **Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**。

因為 GitHub Pages 只有靜態網站、沒有後端，PWA 版改用 YouTube Data API v3 在瀏覽器端蒐集，
使用時需輸入自己的 API 金鑰（只存在瀏覽器 localStorage）。
PWA 版以「片長 ≤ 3 分鐘」判定並排除 Shorts；需要與「影片」分頁完全一致的結果時，請用上面的 Python 版。
