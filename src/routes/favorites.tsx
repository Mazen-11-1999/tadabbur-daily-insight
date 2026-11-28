import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { getArabicAyah, stripOpeningBasmala, type AyahData } from "@/lib/quran-api";
import { DataState } from "@/components/DataState";
import { Button } from "@/components/ui/button";
import { Heart, Loader2, Trash2 } from "lucide-react";
import { AuthHero3D } from "@/components/AuthHero3D";
import { toast } from "sonner";

export const Route = createFileRoute("/favorites")({
  head: () => ({
    meta: [
      { title: "المفضلة — تدبر" },
      { name: "description", content: "آياتك المحفوظة." },
      { property: "og:title", content: "المفضلة — تدبر" },
      { property: "og:description", content: "آياتك المحفوظة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FavoritesPage,
});

function FavoritesPage() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<{ id: string; ayah: AyahData }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user) { setItems([]); return; }
    let alive = true;
    setItems(null); setError(null); setFailed(0);
    (async () => {
      const { data: rows, error: dbError } = await supabase.from("favorites")
        .select("id, surah_number, ayah_number")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      if (!alive) return;
      if (dbError) { setError("تعذّر تحميل المفضلة. أعد المحاولة."); return; }
      const loaded: { id: string; ayah: AyahData }[] = [];
      let misses = 0;
      // Small batches: each verse loads independently and partial results appear progressively.
      for (let i = 0; i < (rows ?? []).length; i += 6) {
        const batch = await Promise.allSettled((rows ?? []).slice(i, i + 6).map(async (r) => ({ id: r.id, ayah: await getArabicAyah(r.surah_number, r.ayah_number) })));
        if (!alive) return;
        batch.forEach((r) => r.status === "fulfilled" ? loaded.push(r.value) : misses++);
        setItems([...loaded]); setFailed(misses);
      }
      if (!rows?.length) setItems([]);
      else if (!loaded.length) setError("تعذّر تحميل نصوص الآيات المفضلة. أعد المحاولة.");
    })();
    return () => { alive = false; };
  }, [user, attempt]);

  const remove = async (id: string) => {
    await supabase.from("favorites").delete().eq("id", id);
    setItems((it) => (it ?? []).filter((i) => i.id !== id));
    toast.success("أُزيلت من المفضلة");
  };

  if (authLoading) return <AppShell><div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gold" /></div></AppShell>;

  if (!user) {
    return (
      <AppShell>
        <AuthHero3D
          title="المفضّلة بانتظارك"
          subtitle="سجّل الدخول لحفظ آياتك المفضّلة والرجوع إليها متى شئت."
        />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <header className="mb-6">
        <h1 className="font-arabic text-3xl font-bold text-gradient-gold mb-2">المفضلة</h1>
        <p className="text-sm text-muted-foreground">آياتك المحفوظة للتدبر.</p>
      </header>

      {failed > 0 && !error && <p className="mb-4 text-sm text-muted-foreground">تعذّر تحميل {failed} آية. <button className="text-gold underline" onClick={() => setAttempt((n) => n + 1)}>إعادة المحاولة</button></p>}
      {error ? (
        <DataState error={error} retry={() => setAttempt((n) => n + 1)} />
      ) : items === null ? (
        <DataState loading />
      ) : items.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          لم تحفظ آيات بعد. <Link to="/quran" className="text-gold hover:underline">تصفح المصحف</Link>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((it) => (
            <div key={it.id} className="rounded-2xl border border-border/40 bg-card p-5">
              <div className="flex items-center justify-between mb-3">
                <Link
                  to="/surah/$surahNumber"
                  params={{ surahNumber: String(it.ayah.surah.number) }}
                  className="text-sm text-gold hover:underline"
                >
                  سورة {it.ayah.surah.name} — آية {it.ayah.numberInSurah}
                </Link>
                <Button size="sm" variant="ghost" onClick={() => remove(it.id)} className="text-destructive hover:bg-destructive/10">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
              <p className="ayah-text text-lg leading-[2.4] text-foreground">{stripOpeningBasmala(it.ayah.text, it.ayah.surah.number, it.ayah.numberInSurah)}</p>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}