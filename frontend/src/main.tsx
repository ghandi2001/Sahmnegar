import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  ChartCandlestick,
  ChartNoAxesCombined,
  ChevronLeft,
  CircleHelp,
  Database,
  FileChartColumn,
  GitCompareArrows,
  Layers3,
  LayoutDashboard,
  Menu,
  Plus,
  SlidersHorizontal,
  SquareStack,
  Target,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Card } from "@/components/ui/card";
import { DirectionProvider } from "@/components/ui/direction";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  api,
  fmt,
  usd,
  Pick,
  Panel,
  Plot,
  Blank,
  Notice,
  useData,
  disclaimer,
  type Dataset,
  type Point,
  type State,
} from "./shared";
import {
  Dates,
  Engineering,
  History,
  ImportDialog,
  type Range,
} from "./Market";
import { Training } from "./Training";
import { Forecast, Evaluation } from "./Evaluation";
import layers from "./layers.svg";
import "@fontsource-variable/vazirmatn";
import "./index.css";

const pages = [
  ["نمای کلی بازار", LayoutDashboard],
  ["انتخاب نماد", SquareStack],
  ["داده‌های تاریخی", Database],
  ["مهندسی ویژگی‌ها", SlidersHorizontal],
  ["آموزش مدل", BrainCircuit],
  ["پیش‌بینی قیمت", Target],
  ["مقایسه مدل‌ها", GitCompareArrows],
  ["گزارش عملکرد", FileChartColumn],
] as const;
const groups: Record<number, string> = {
  0: "بازار",
  3: "مدل‌سازی",
  6: "ارزیابی",
};
const intro = [
  [
    2,
    Database,
    "داده‌های تاریخی",
    "قیمت و حجم معاملات را وارد کنید و کیفیت داده‌ها را بررسی کنید.",
  ],
  [
    4,
    BrainCircuit,
    "آموزش مدل",
    "ویژگی‌ها و طول توالی را انتخاب کنید و مدل RNN یا LSTM را آموزش دهید.",
  ],
  [
    6,
    ChartNoAxesCombined,
    "مقایسه عملکرد",
    "خطای هر مدل را با آخرین قیمت پایانی به‌عنوان مدل مبنا مقایسه کنید.",
  ],
] as const;
function Welcome({
  add,
  go,
  guide,
}: {
  add: () => void;
  go: (i: number) => void;
  guide: () => void;
}) {
  return (
    <>
      <Card className="hero">
        <div>
          <div className="eyebrow">
            <Layers3 size={16} />
            شروع کار با سهم‌نگار
          </div>
          <h2>اولین نماد خود را اضافه کنید</h2>
          <p>
            برای بررسی روند قیمت و مقایسه پیش‌بینی مدل‌ها، داده‌های تاریخی یک
            سهم را از فایل CSV یا یاهو فایننس وارد کنید.
          </p>
          <div className="row mt-6">
            <Button size="lg" onClick={add}>
              <Plus />
              افزودن نماد
            </Button>
            <Button size="lg" variant="outline" onClick={guide}>
              <BookOpen />
              راهنمای شروع
            </Button>
          </div>
        </div>
        <img alt="" src={layers} />
      </Card>
      <div className="row section">
        <h2>مسیر تحلیل</h2>
        <Separator className="flex-1" />
      </div>
      <div className="steps">
        {intro.map(([id, Icon, title, desc], i) => (
          <Card key={id} className="step">
            <div className="flex items-center justify-between">
              <span className="stepicon">
                <Icon size={21} />
              </span>
              <span className="stepno">۰{fmt(i + 1)}</span>
            </div>
            <h3>{title}</h3>
            <p>{desc}</p>
            <Button variant="ghost" onClick={() => go(id)}>
              مشاهده بخش <ArrowLeft />
            </Button>
          </Card>
        ))}
      </div>
    </>
  );
}
function App() {
  const [page, navigate] = useState(0),
    [mobile, show] = useState(false),
    [help, guide] = useState(false),
    [add, open] = useState(false);
  const [state, update] = useState<State>(),
    [error, fail] = useState(""),
    [key, select] = useState("");
  const [dates, range] = useState<Range>(),
    [reportDates, setReportDates] = useState<Range>(),
    [columns, change] = useState(["Close"]);
  const ds = state?.datasets.find((d) => d.id === key) || state?.datasets[0];
  const runs = state?.runs.filter((r) => r.config.dataset === ds?.id) || [];
  const active = state?.runs.find((r) =>
    ["running", "queued", "stopping"].includes(r.status),
  );
  function refresh() {
    api<State>("state")
      .then((s) => {
        update(s);
        fail("");
      })
      .catch((e) => fail(e.message));
  }
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    if (active) {
      const timer = setInterval(refresh, 1500);
      return () => clearInterval(timer);
    }
  }, [active?.id]);
  const { data, error: loadError } = useData<Point[]>(
    ds ? "datasets/" + ds.id : "",
  );
  function go(i: number) {
    navigate(i);
    show(false);
    window.scrollTo(0, 0);
  }
  function choose(id: string) {
    select(id);
    range(undefined);
  }
  function done(d: Dataset) {
    update((s) => (s ? { ...s, datasets: [d, ...s.datasets] } : s));
    choose(d.id);
    go(2);
    refresh();
  }
  const sidebar = (
    <div className="sidebar">
      <div className="logo">
        <span>
          <ChartCandlestick size={23} strokeWidth={2.5} />
        </span>
        سهم‌نگار
      </div>
      <nav>
        {pages.map(([name, Icon], i) => (
          <div key={i}>
            {groups[i] && <small>{groups[i]}</small>}
            <Button
              variant="ghost"
              aria-current={page === i ? "page" : undefined}
              onClick={() => go(i)}
            >
              <Icon />
              {name}
              {i === 4 && active && <i className="dot" />}
            </Button>
          </div>
        ))}
      </nav>
      <div className="aside-bottom">
        <Separator />
        <Button variant="ghost" onClick={() => guide(true)}>
          <CircleHelp />
          راهنما و روش ارزیابی
        </Button>
        <div className="row">
          <Activity size={16} className={error ? "" : "text-primary"} />
          <small>
            {error
              ? "سرویس در دسترس نیست"
              : state
                ? "اتصال به سرور محلی"
                : "در حال اتصال…"}
          </small>
        </div>
      </div>
    </div>
  );
  const all = state?.datasets || [];
  const selected: Range =
    page === 7
      ? reportDates || [
          all.map((d) => d.start).sort()[0] || "",
          all
            .map((d) => d.end)
            .sort()
            .at(-1) || "",
        ]
      : dates || [ds?.start || "", ds?.end || ""];
  const rows = (data || []).filter(
    (r) => String(r.Date) >= selected[0] && String(r.Date) <= selected[1],
  );
  const latest = rows.at(-1);
  const addButton = (
    <Button onClick={() => open(true)}>
      <Plus />
      افزودن نماد
    </Button>
  );
  const needData = (
    <Blank title="ابتدا یک نماد اضافه کنید" action={addButton}>
      یک فایل محلی وارد کنید یا دریافت داده از یاهو فایننس را تأیید کنید.
    </Blank>
  );
  const version = state?.runs.map((r) => r.id + r.status).join("") || "";
  return (
    <>
      <aside>{sidebar}</aside>
      <Sheet open={mobile} onOpenChange={show}>
        <SheetContent side="right" className="w-64">
          <SheetTitle className="sr-only">فهرست</SheetTitle>
          {sidebar}
        </SheetContent>
      </Sheet>
      <main>
        <header>
          <div className="row">
            <Button
              variant="ghost"
              className="mobile"
              size="icon"
              aria-label="فهرست"
              onClick={() => show(true)}
            >
              <Menu />
            </Button>
            <span>داشبورد</span>
            <ChevronLeft size={15} />
            <b>{pages[page][0]}</b>
          </div>
          <div className="row today">
            <CalendarDays size={16} />
            {new Date().toLocaleDateString("fa-IR", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </div>
        </header>
        <article>
          <div className="title">
            <div>
              <h1>{pages[page][0]}</h1>
              {page === 0 && (
                <p>بررسی داده‌های بازار و عملکرد مدل‌های پیش‌بینی قیمت</p>
              )}
            </div>
            {ds && page !== 1 && (
              <div className="row">
                {page !== 7 && (
                  <Pick
                    label="انتخاب نماد"
                    options={Object.fromEntries(
                      state!.datasets.map((d) => [
                        d.id,
                        d.symbol + " · " + d.id.slice(0, 6),
                      ]),
                    )}
                    value={ds.id}
                    onChange={choose}
                  />
                )}
                {[0, 2, 3, 6, 7].includes(page) && (
                  <Dates
                    value={selected}
                    set={page === 7 ? setReportDates : range}
                  />
                )}
                {page === 0 && addButton}
              </div>
            )}
            {page === 1 && addButton}
          </div>
          {error ? (
            <>
              <Notice text={error} />
              <Button onClick={refresh}>تلاش دوباره</Button>
            </>
          ) : !state ? (
            <Skeleton className="h-64" />
          ) : !ds ? (
            page === 0 ? (
              <Welcome
                add={() => open(true)}
                go={go}
                guide={() => guide(true)}
              />
            ) : (
              needData
            )
          ) : (
            <>
              <Notice text={loadError} />
              {page === 1 && (
                <Panel title="نسخه‌های ثبت‌شده">
                  {state.datasets.map((d) => (
                    <div key={d.id} className="dataset">
                      <Badge>{d.symbol}</Badge>
                      <bdi>
                        {d.start} — {d.end}
                      </bdi>
                      <small>
                        {d.source} • {fmt(d.quality.valid)} رکورد •{" "}
                        {d.id.slice(0, 6)}
                      </small>
                      <Button
                        variant="outline"
                        onClick={() => {
                          choose(d.id);
                          go(2);
                        }}
                      >
                        نمایش داده‌ها
                      </Button>
                    </div>
                  ))}
                </Panel>
              )}
              {[0, 2, 3].includes(page) &&
                (!data ? (
                  <Skeleton className="h-64" />
                ) : !rows.length ? (
                  <Blank>بازه انتخابی را تغییر دهید.</Blank>
                ) : page === 3 ? (
                  <Engineering data={rows} columns={columns} set={change} />
                ) : (
                  <>
                    {page === 0 && (
                      <div className="stats">
                        {[
                          ["آخرین جلسه", latest?.Date],
                          ["قیمت پایانی", usd(latest?.Close)],
                          [
                            "بازده روزانه",
                            typeof latest?.Return === "number"
                              ? fmt(100 * latest.Return) + "٪"
                              : "—",
                          ],
                          [
                            "نوسانات بازار",
                            typeof latest?.Volatility20 === "number"
                              ? fmt(100 * latest.Volatility20) + "٪"
                              : "—",
                          ],
                        ].map(([label, v]) => (
                          <div key={String(label)}>
                            <small>{label}</small>
                            <strong dir="ltr">{v}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                    <Panel
                      title="قیمت تاریخی"
                      action={
                        <Badge variant="secondary">{ds.symbol} • USD</Badge>
                      }
                    >
                      <Plot data={rows} series={{ Close: "قیمت واقعی" }} />
                    </Panel>
                    <Panel title="حجم معاملات">
                      <Plot
                        bar
                        data={rows}
                        series={{ Volume: "حجم معاملات" }}
                      />
                    </Panel>
                    {page === 2 && (
                      <History
                        key={ds.id + selected.join()}
                        data={rows}
                        ds={ds}
                      />
                    )}
                  </>
                ))}
              {page === 4 && (
                <Training
                  key={ds.id}
                  columns={columns}
                  dataset={ds.id}
                  runs={runs}
                  active={active}
                  refresh={refresh}
                />
              )}
              {page === 5 && <Forecast runs={runs} />}
              {(page === 6 || page === 7) && (
                <Evaluation
                  key={ds.id + page}
                  runs={runs}
                  range={selected}
                  report={page === 7}
                  version={
                    String(version.length) +
                    state.runs.filter((r) => r.status === "completed").length
                  }
                />
              )}
            </>
          )}
          <footer>{disclaimer}</footer>
        </article>
      </main>
      {add && <ImportDialog open close={() => open(false)} done={done} />}
      <Dialog open={help} onOpenChange={guide}>
        <DialogContent dir="rtl">
          <DialogTitle>راهنمای سهم‌نگار</DialogTitle>
          <DialogDescription>
            هدف، پیش‌بینی قیمت پایانی جلسه معاملاتی بعد است.
          </DialogDescription>
          <h3>۱. انتخاب نماد</h3>
          <p>
            یک نماد دلاری آمریکا با دست‌کم یک سال داده پیوسته انتخاب کنید.
            دریافت از یاهو به تأیید شما نیاز دارد. فایل CSV روی همین دستگاه
            پردازش می‌شود.
          </p>
          <h3>۲. ساخت و آموزش مدل</h3>
          <p>
            ویژگی‌ها را انتخاب کنید. مدل‌ها با توالی‌های ۷، ۱۴، ۳۰ یا ۶۰ جلسه و
            تاریخ‌های هدف مشترک مقایسه می‌شوند. هر بار فقط یک مدل اجرا می‌شود.
          </p>
          <h3>۳. سنجش عملکرد</h3>
          <p>
            برای هر دو مدل، یک نسخه داده، ویژگی‌ها و روش ارزیابی یکسان انتخاب
            کنید. ابتدا تنظیمات را اعتبارسنجی کنید. پس از تثبیت آن‌ها از آزمون
            نهایی استفاده کنید. نمودارها از چپ به راست و تاریخ‌های بازار میلادی
            هستند.
          </p>
          <Button
            onClick={() => {
              guide(false);
              open(true);
            }}
          >
            <Upload />
            افزودن داده‌ها
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <DirectionProvider dir="rtl">
    <TooltipProvider>
      <App />
    </TooltipProvider>
  </DirectionProvider>,
);
