// 듣기·읽기 페이지가 같이 쓰는 부분: 키 저장, 비공개 저장소 읽기, 노트 동기화.
const store = {
  get(k){ try { return JSON.parse(localStorage.getItem(k) || "null"); } catch(e){ return null; } },
  set(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
};
const REPO = "https://api.github.com/repos/paul1405dev-hub/listening-notes-private/contents/";

function gh(path, opt = {}){
  const tok = store.get("ghToken");
  if (!tok) return Promise.reject(new Error("no-token"));
  return fetch(REPO + path, { cache: "no-store", ...opt,
    headers: { Authorization: "Bearer " + tok, Accept: "application/vnd.github+json", ...(opt.headers || {}) } });
}
const b64 = {
  enc(s){ let bin = ""; for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b); return btoa(bin); },
  dec(s){ return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, "")), c => c.charCodeAt(0))); }
};

// 노트: 이 기기(localStorage)에 바로 저장하고, 잠시 뒤 비공개 저장소 notes/<key>.txt 에 올린다.
// 다른 기기에서 고친 내용과 부딪히면 줄 단위로 합친다 — 지운 줄은 지우고, 새로 적은 줄은 둘 다 남긴다.
const Notes = {
  key: null, box: null, stat: null, timer: null, busy: false, again: false,
  local(k){ return store.get("notes:" + k) || ""; },
  merge(base, mine, theirs){
    if (mine === base) return theirs;
    if (theirs === base || theirs === mine) return mine;
    const L = s => s.split("\n").filter(l => l.trim());
    const b = new Set(L(base)), m = new Set(L(mine)), t = new Set(L(theirs));
    const gone = [...b].filter(l => !m.has(l));
    const keep = L(theirs).filter(l => !gone.includes(l));
    const add = L(mine).filter(l => !b.has(l) && !t.has(l));
    return keep.concat(add).join("\n");
  },
  say(s){ if (this.stat) this.stat.textContent = s; },
  open(k, box, stat){
    this.key = k; this.box = box; this.stat = stat;
    box.value = this.local(k);
    this.say("");
    this.sync(k);
  },
  edit(text){
    const k = this.key;
    store.set("notes:" + k, text);
    this.say("이 기기에 저장됨");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(k), 1500);
  },
  async sync(k){
    if (!store.get("ghToken")) { this.say(this.local(k) ? "이 기기에만 저장됨 — 키를 넣으면 저장소에도 올라가" : ""); return; }
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try {
      for (let tries = 0; tries < 3; tries++) {
        const mine = this.local(k), base = store.get("notesBase:" + k) || "";
        const r = await gh("notes/" + k + ".txt");
        if (r.status !== 200 && r.status !== 404) { this.say("저장소 읽기 실패(" + r.status + ") — 이 기기에만 저장됨"); return; }
        const j = r.status === 200 ? await r.json() : null;
        const theirs = j ? b64.dec(j.content) : "", sha = j ? j.sha : undefined;
        const merged = this.merge(base, mine, theirs);
        if (merged !== theirs) {
          const w = await gh("notes/" + k + ".txt", { method: "PUT",
            body: JSON.stringify({ message: "notes: " + k, content: b64.enc(merged), ...(sha ? { sha } : {}) }) });
          if (w.status === 409 || w.status === 422) continue;
          if (w.status === 403 || w.status === 401) { this.say("이 기기에만 저장됨 — 키에 쓰기 권한이 없어"); return; }
          if (!w.ok) { this.say("올리기 실패(" + w.status + ") — 이 기기에만 저장됨"); return; }
        }
        store.set("notesBase:" + k, merged);
        if (this.local(k) === mine) {
          store.set("notes:" + k, merged);
          if (this.key === k && this.box.value !== merged) this.box.value = merged;
          this.say(merged ? "저장소에 올라감 ✓" : "");
        } else this.again = true;
        return;
      }
      this.say("다른 기기와 동시에 고쳐져서 못 올렸어 — 다음에 적을 때 다시 올릴게");
    } catch(e) {
      this.say("인터넷이 안 돼서 이 기기에만 저장됨");
    } finally {
      this.busy = false;
      if (this.again) { this.again = false; clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(this.key), 1500); }
    }
  }
};
document.addEventListener("visibilitychange", () => { if (!document.hidden && Notes.key) Notes.sync(Notes.key); });
