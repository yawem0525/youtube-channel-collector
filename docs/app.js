"use strict";
const $ = (id) => document.getElementById(id);
const API = "https://www.googleapis.com/youtube/v3";
let csvText = "", csvName = "videos.csv";

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
let deferredInstall = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); deferredInstall = e; $("install").hidden = false;
});
$("install").onclick = async () => { if (deferredInstall) await deferredInstall.prompt(); };

$("apikey").value = localStorage.getItem("ytApiKey") || "";
$("channel").value = localStorage.getItem("ytChannel") || "";

async function api(path, params, key) {
  const url = `${API}/${path}?${new URLSearchParams({ ...params, key })}`;
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
  return data;
}

function parseChannel(input) {
  input = input.trim();
  const handle = input.match(/@[\w.\-]+/);
  if (handle && !/^UC[\w-]{22}$/.test(input)) return { forHandle: handle[0] };
  const id = input.match(/UC[\w-]{22}/);
  if (id) return { id: id[0] };
  throw new Error("無法辨識頻道，請輸入 @handle、頻道網址或 UC 開頭的頻道 ID");
}

function durationSec(iso) { // PT1H2M3S -> 3723
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || "");
  return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : "";
}
function taipeiDate(iso) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" })
    .format(new Date(iso)); // YYYY-MM-DD
}
const csvCell = (v) => /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v);

async function collect() {
  const channel = $("channel").value, key = $("apikey").value.trim();
  if (!channel.trim()) throw new Error("請輸入頻道");
  if (!key) throw new Error("請輸入 YouTube Data API 金鑰");
  localStorage.setItem("ytApiKey", key);
  localStorage.setItem("ytChannel", channel);
  const limit = parseInt($("limit").value, 10) || Infinity;
  const started = new Date();

  $("status").textContent = "查詢頻道中…";
  const ch = await api("channels", { part: "id,contentDetails,snippet", ...parseChannel(channel) }, key);
  const item = ch.items?.[0];
  if (!item) throw new Error("找不到這個頻道");
  const uploads = item.contentDetails.relatedPlaylists.uploads;
  csvName = `${(item.snippet.customUrl || item.id).replace("@", "")}_videos.csv`;

  const ids = [];
  let pageToken = "";
  do {
    const page = await api("playlistItems",
      { part: "contentDetails", playlistId: uploads, maxResults: 50, pageToken }, key);
    for (const it of page.items || []) ids.push(it.contentDetails.videoId);
    pageToken = page.nextPageToken || "";
    $("status").textContent = `已列出 ${ids.length} 支影片…`;
  } while (pageToken && ids.length < limit);

  const rows = [];
  const bar = $("bar"); bar.hidden = false;
  const targets = ids.slice(0, limit);
  for (let i = 0; i < targets.length; i += 50) {
    const batch = targets.slice(i, i + 50);
    const data = await api("videos",
      { part: "snippet,statistics,contentDetails,liveStreamingDetails", id: batch.join(",") }, key);
    const byId = new Map((data.items || []).map((v) => [v.id, v]));
    for (const id of batch) {
      const v = byId.get(id);
      if (!v) { rows.push([id, "", "", "", "", "", "", `https://www.youtube.com/watch?v=${id}`]); continue; }
      if (v.snippet.liveBroadcastContent !== "none" || v.liveStreamingDetails) continue; // 直播/直播回放
      const dur = durationSec(v.contentDetails.duration);
      if ($("excludeShorts").checked && dur !== "" && dur <= 180) continue; // Shorts 判定
      const s = v.statistics || {};
      rows.push([id, v.snippet.title, taipeiDate(v.snippet.publishedAt), dur,
        s.viewCount ?? "", s.likeCount ?? "", s.commentCount ?? "",
        `https://www.youtube.com/watch?v=${id}`]);
    }
    bar.value = Math.round(((i + batch.length) / targets.length) * 100);
    $("status").textContent = `蒐集中 ${Math.min(i + 50, targets.length)}/${targets.length}…`;
  }
  bar.hidden = true;

  const header = ["video_id", "title", "publish_date", "duration_sec", "views", "likes", "comments", "url"];
  csvText = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
  const blanks = rows.flat().filter((c) => c === "").length;
  const fmt = (d) => d.toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });
  $("status").textContent =
    `完成：總筆數 ${rows.length}，留空欄位 ${blanks} 格，擷取時間 ${fmt(started)} – ${fmt(new Date())}（Asia/Taipei）`;
  $("download").disabled = false;
  $("tableWrap").innerHTML = "<table><thead><tr>" +
    header.map((h) => `<th>${h}</th>`).join("") + "</tr></thead><tbody>" +
    rows.slice(0, 100).map((r) => "<tr>" + r.map((c) =>
      `<td>${String(c).replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</td>`).join("") + "</tr>").join("") +
    "</tbody></table>" + (rows.length > 100 ? `<p class="hint">僅預覽前 100 列，完整資料請下載 CSV。</p>` : "");
}

$("run").onclick = async () => {
  $("run").disabled = true; $("download").disabled = true;
  try { await collect(); }
  catch (e) { $("status").textContent = `錯誤：${e.message}`; $("bar").hidden = true; }
  finally { $("run").disabled = false; }
};
$("download").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csvText], { type: "text/csv;charset=utf-8" }));
  a.download = csvName; a.click(); URL.revokeObjectURL(a.href);
};
