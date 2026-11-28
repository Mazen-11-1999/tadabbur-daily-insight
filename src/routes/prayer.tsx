import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Moon, Sun, Sunrise, Sunset, MapPin, Loader2, Play, Pause, Bell } from "lucide-react";
import { toast } from "sonner";
import { DataState } from "@/components/DataState";
import { localDateKey } from "@/lib/quran-display";
import { fetchJson } from "@/lib/reliable-fetch";
import { z } from "zod";

export const Route = createFileRoute("/prayer")({
  head: () => ({
    meta: [
      { title: "مواقيت الصلاة والأذان — تدبر" },
      { name: "description", content: "مواقيت الصلاة حسب موقعك مع العد التنازلي للصلاة القادمة وتشغيل الأذان." },
      { property: "og:title", content: "مواقيت الصلاة والأذان — تدبر" },
      { property: "og:description", content: "مواقيت دقيقة حسب موقعك مع تنبيه الأذان." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PrayerPage,
});

const ADHAN_URL = "https://cdn.aladhan.com/audio/adhans/a1.mp3";

const PRAYERS = [
  { key: "Fajr", label: "الفجر", icon: Sunrise },
  { key: "Dhuhr", label: "الظهر", icon: Sun },
  { key: "Asr", label: "العصر", icon: Sun },
  { key: "Maghrib", label: "المغرب", icon: Sunset },
  { key: "Isha", label: "العشاء", icon: Moon },
] as const;

export const PRAYER_METHODS = [
  { id: 4, label: "أم القرى (مكة)" }, { id: 3, label: "رابطة العالم الإسلامي" }, { id: 5, label: "الهيئة المصرية" },
  { id: 9, label: "الكويت" }, { id: 10, label: "قطر" }, { id: 1, label: "جامعة كراتشي" }, { id: 2, label: "أمريكا الشمالية (ISNA)" },
] as const;
const timingSchema = z.object({ timings: z.record(z.string()), date: z.object({ hijri: z.object({ day: z.string(), year: z.string(), month: z.object({ ar: z.string() }) }) }).partial().optional() });
type Cached = { timings: Record<string, string>; hijri: string; label: string };
const clock = (t: string) => t.slice(0, 5);

const toArabic = (s: string) => s.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);

function fmt12(t: string) {
  const [h, m] = clock(t).split(":").map(Number);
  const period = h < 12 ? "ص" : "م";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${toArabic(String(hh))}:${toArabic(String(m).padStart(2, "0"))} ${period}`;
}

function PrayerPage() {
  const [timings, setTimings] = useState<Record<string, string> | null>(null);
  const [place, setPlace] = useState("");
  const [hijri, setHijri] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState(4);
  const [location, setLocation] = useState<{ lat: number; lon: number; label: string } | null>(null);
  const [day, setDay] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const notifiedRef = useRef<string>("");

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const load = async (lat: number, lon: number, label: string, calcMethod: number) => {
    const d = new Date();
    const today = localDateKey(d);
    const cacheKey = `prayer_times:${today}:${lat.toFixed(3)}:${lon.toFixed(3)}:${calcMethod}`;
    setLoading(true); setError(null); setPlace(label); setDay(today);
    localStorage.setItem("prayer_loc", JSON.stringify({ lat, lon, label }));
    const apply = (c: Cached) => { setTimings(c.timings); setHijri(c.hijri); setPlace(c.label); };
    let cached: Cached | null = null;
    try { cached = JSON.parse(localStorage.getItem(cacheKey) ?? "null"); } catch { cached = null; }
    if (cached) { apply(cached); setLoading(false); }
    try {
      const date = `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
      const j = await fetchJson(`https://api.aladhan.com/v1/timings/${date}?latitude=${lat}&longitude=${lon}&method=${calcMethod}`, (v) => timingSchema.parse(v));
      if (PRAYERS.some((p) => !/^\d{2}:\d{2}/.test(j.timings[p.key] ?? ""))) throw new Error("bad timings");
      const h = j.date?.hijri;
      const fresh = { timings: j.timings, hijri: h ? `${toArabic(h.day)} ${h.month.ar} ${toArabic(h.year)}هـ` : "", label };
      apply(fresh);
      try { localStorage.setItem(cacheKey, JSON.stringify(fresh)); } catch { /* storage full */ }
    } catch {
      if (!cached) setError("تعذّر جلب مواقيت الصلاة ولا توجد مواقيت محفوظة لهذا اليوم.");
      else toast.info("تُعرض المواقيت المحفوظة لهذا اليوم لعدم توفر الاتصال", { id: "prayer-offline" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const m = Number(localStorage.getItem("prayer_method"));
    if (PRAYER_METHODS.some((x) => x.id === m)) setMethod(m);
    let loc = { lat: 21.4225, lon: 39.8262, label: "مكة المكرمة (افتراضي)" };
    try { const saved = JSON.parse(localStorage.getItem("prayer_loc") ?? "null"); if (typeof saved?.lat === "number" && typeof saved?.lon === "number") loc = saved; } catch { /* default */ }
    setLocation(loc);
  }, []);

  useEffect(() => { if (location) void load(location.lat, location.lon, location.label, method); }, [location, method]);
  // Reload automatically when the local day changes while the page stays open.
  useEffect(() => { if (location && day && localDateKey(now) !== day) void load(location.lat, location.lon, location.label, method); }, [now]);

  const useMyLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("تحديد الموقع غير مدعوم في متصفحك");
      return;
    }
    toast.info("جارٍ تحديد موقعك...");
    navigator.geolocation.getCurrentPosition(
      (pos) => setLocation({ lat: pos.coords.latitude, lon: pos.coords.longitude, label: "موقعي الحالي" }),
      () => toast.error("تعذّر الوصول إلى موقعك، فعّل إذن الموقع"),
      { timeout: 10000 },
    );
  };

  // Next prayer + countdown
  let nextKey = "";
  let nextLabel = "";
  let remaining = "";
  if (timings) {
    const mins = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    for (const p of PRAYERS) {
      const t = timings[p.key];
      if (!t) continue;
      const [h, m] = clock(t).split(":").map(Number);
      const pm = h * 60 + m;
      if (pm > mins) { nextKey = p.key; nextLabel = p.label; 
        const diff = (pm - mins) * 60;
        const hh = Math.floor(diff / 3600), mm = Math.floor((diff % 3600) / 60), ss = Math.floor(diff % 60);
        remaining = `${toArabic(String(hh).padStart(2, "0"))}:${toArabic(String(mm).padStart(2, "0"))}:${toArabic(String(ss).padStart(2, "0"))}`;
        break;
      }
    }
    if (!nextKey) { nextKey = "Fajr"; nextLabel = "الفجر (غداً)"; remaining = "—"; }
  }

  // Local notification when a prayer time hits while the app is open
  useEffect(() => {
    if (!timings || typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    for (const p of PRAYERS) {
      if (clock(timings[p.key] ?? "") === hm && notifiedRef.current !== `${day}-${p.key}`) {
        notifiedRef.current = `${day}-${p.key}`;
        new Notification("حان الآن وقت " + p.label, { body: place, icon: "/icon-192.png" });
        void startAdhan();
      }
    }
  }, [now, timings]);

  const adhanAudio = () => {
    if (!audioRef.current) {
      audioRef.current = new Audio(ADHAN_URL);
      audioRef.current.addEventListener("ended", () => setPlaying(false));
      audioRef.current.addEventListener("pause", () => setPlaying(false));
      audioRef.current.addEventListener("error", () => { setPlaying(false); toast.error("تعذّر تحميل صوت الأذان", { id: "adhan-error" }); });
    }
    return audioRef.current;
  };
  /** Automatic playback: starts from the beginning and explains browser autoplay blocking. */
  const startAdhan = async () => {
    const audio = adhanAudio();
    audio.currentTime = 0;
    try { await audio.play(); setPlaying(true); }
    catch (e) {
      setPlaying(false);
      toast.error(e instanceof DOMException && e.name === "NotAllowedError" ? "حان وقت الصلاة، لكن المتصفح منع تشغيل الأذان تلقائياً. اضغط «استمع للأذان»." : "تعذّر تشغيل الأذان", { id: "adhan-error" });
    }
  };
  const toggleAdhan = () => {
    const audio = adhanAudio();
    if (playing) { audio.pause(); setPlaying(false); } else void startAdhan();
  };

  const enableAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const p = await Notification.requestPermission();
    if (p === "granted") toast.success("سيتم تنبيهك عند دخول وقت الصلاة أثناء فتح التطبيق");
    else toast.error("لم يتم منح إذن الإشعارات");
  };

  return (
    <AppShell>
      <header className="mb-6">
        <h1 className="font-arabic text-2xl font-bold text-gradient-gold">مواقيت الصلاة</h1>
        <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1">
          <MapPin className="w-3.5 h-3.5" /> {place || "..."} {hijri && `· ${hijri}`}
        </p>
      </header>

      <label className="mb-4 block text-xs text-muted-foreground">
        طريقة الحساب
        <select value={method} onChange={(e) => { const m = Number(e.target.value); setMethod(m); localStorage.setItem("prayer_method", String(m)); }}
          className="mt-1 h-10 w-full rounded-lg border border-border/60 bg-background px-2 text-sm text-foreground">
          {PRAYER_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      {(loading && !timings) || error || !timings ? (
        <div className="rounded-3xl border border-border/40">
          <DataState loading={loading} error={error} empty="لا توجد مواقيت متاحة." retry={() => location && void load(location.lat, location.lon, location.label, method)} />
        </div>
      ) : (
        <>
          <section className="rounded-3xl border border-gold/25 bg-gradient-to-br from-gold/10 to-transparent p-6 text-center mb-6">
            <div className="text-xs text-muted-foreground">الصلاة القادمة</div>
            <div className="font-arabic text-3xl font-bold text-gradient-gold mt-1">{nextLabel}</div>
            <div className="text-2xl font-mono text-gold mt-2 tracking-widest">{remaining}</div>
          </section>

          <section className="rounded-2xl border border-border/40 bg-card divide-y divide-border/40 mb-6">
            {PRAYERS.map(({ key, label, icon: Icon }) => (
              <div
                key={key}
                className={`flex items-center justify-between px-5 py-4 ${key === nextKey ? "bg-gold/5" : ""}`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-5 h-5 ${key === nextKey ? "text-gold" : "text-muted-foreground"}`} />
                  <span className={key === nextKey ? "text-gold font-bold" : "text-foreground"}>{label}</span>
                </div>
                <span className="text-sm text-foreground/90">{timings?.[key] ? fmt12(timings[key]) : "—"}</span>
              </div>
            ))}
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Button variant="outline" onClick={useMyLocation}>
              <MapPin className="w-4 h-4 ml-2" /> استخدم موقعي
            </Button>
            <Button variant="outline" onClick={enableAlerts}>
              <Bell className="w-4 h-4 ml-2" /> تفعيل تنبيه الأذان
            </Button>
            <Button className="bg-gradient-gold text-primary-foreground shadow-gold" onClick={toggleAdhan}>
              {playing ? <Pause className="w-4 h-4 ml-2" /> : <Play className="w-4 h-4 ml-2" />}
              {playing ? "إيقاف الأذان" : "استمع للأذان"}
            </Button>
          </div>
        </>
      )}
    </AppShell>
  );
}
