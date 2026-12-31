import { useState, lazy, Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CalendarDays, Download, FileUp } from "lucide-react";

import {
  api,
  fmt,
  Panel,
  Plot,
  Notice,
  Pager,
  Pick,
  type Point,
  type Dataset,
} from "./shared";

const RangeCalendar = lazy(() => import("./RangeCalendar"));
export type Range = [string, string];
const today = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
export function Dates({
  value,
  set,
}: {
  value: Range;
  set: (v: Range) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="date">
          <CalendarDays />
          <bdi dir="ltr">
            {value[0]} — {value[1]}
          </bdi>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto max-w-[95vw]" dir="rtl">
        <h3>انتخاب بازه زمانی میلادی</h3>
        <Suspense fallback={<p>تقویم در حال بارگذاری است…</p>}>
          <RangeCalendar value={value} set={set} today={today} />
        </Suspense>
        {["از تاریخ", "تا تاریخ"].map((name, i) => (
          <Label key={i} className="mt-2">
            {name}
            <Input
              className="w-40"
              dir="ltr"
              type="date"
              max={today}
              value={value[i]}
              onChange={(e) => {
                if (e.target.value)
                  set(
                    i ? [value[0], e.target.value] : [e.target.value, value[1]],
                  );
              }}
            />
          </Label>
        ))}
      </PopoverContent>
    </Popover>
  );
}
export function ImportDialog({
  open,
  close,
  done,
}: {
  open: boolean;
  close: () => void;
  done: (data: Dataset) => void;
}) {
  const [symbol, sym] = useState("AAPL"),
    [source, src] = useState("CSV"),
    [basis, changeBasis] = useState("close");
  const [dates, setDates] = useState<Range>(["2015-01-01", today]);
  const [file, choose] = useState<File>(),
    [consent, agree] = useState(false),
    [loading, busy] = useState(false),
    [error, fail] = useState("");
  const yahoo = source === "Yahoo";
  async function submit() {
    busy(true);
    fail("");
    try {
      if (file && !yahoo && file.size > 8000000)
        throw Error("حجم فایل باید کمتر از ۸ مگابایت باشد.");
      const data = await api<Dataset>("datasets", {
        symbol,
        start: dates[0],
        end: dates[1],
        source,
        basis: yahoo ? "close" : basis,
        csv: yahoo ? undefined : await file?.text(),
        confirm_download: yahoo && consent,
      });
      done(data);
      close();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      busy(false);
      agree(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !loading) close();
      }}
    >
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle>افزودن داده‌های بازار</DialogTitle>
          <DialogDescription>
            هر بار یک نماد از بازار سهام آمریکا به دلار وارد کنید.
          </DialogDescription>
        </DialogHeader>
        <div className="fields">
          <div>
            <Label>منبع داده</Label>
            <Pick
              label="منبع داده"
              value={source}
              options={{ CSV: "فایل CSV", Yahoo: "Yahoo Finance" }}
              onChange={(v) => {
                src(v);
                choose(undefined);
                agree(false);
              }}
            />
          </div>
          <div>
            <Label htmlFor="symbol">نماد</Label>
            <Input
              id="symbol"
              dir="ltr"
              value={symbol}
              maxLength={12}
              onChange={(e) => {
                sym(e.target.value.trim().toUpperCase());
                agree(false);
              }}
            />
          </div>
        </div>
        <Label>بازه زمانی</Label>
        <Dates
          value={dates}
          set={(v) => {
            setDates(v);
            agree(false);
          }}
        />
        {yahoo ? (
          <>
            <p>
              دریافت از سرویس غیررسمی yfinance با قیمت Close و ثبت جداگانه سود
              نقدی و تجزیه سهام انجام می‌شود. سابقه قیمت ممکن است بازنگری شده
              باشد.
            </p>
            <Label className="check">
              <Checkbox
                checked={consent}
                onCheckedChange={(v) => agree(v === true)}
              />
              مجوز استفاده دارم و دریافت این نماد و بازه را تأیید می‌کنم.
            </Label>
          </>
        ) : (
          <>
            <Label htmlFor="csv">فایل CSV محلی یا Kaggle</Label>
            <Input
              id="csv"
              type="file"
              accept=".csv,.txt"
              dir="ltr"
              onChange={(e) => choose(e.target.files?.[0])}
            />
            <p>
              تاریخ میلادی با قالب YYYY-MM-DD و ستون‌های زیر لازم است. برای فایل
              چندنمادی ستون Symbol را اضافه کنید.
            </p>
            <code dir="ltr">Date, Open, High, Low, Close, Volume</code>
            <Pick
              label="مبنای قیمت"
              value={basis}
              onChange={changeBasis}
              options={{
                close: "قیمت پایانی منبع",
                adjusted: "تمام قیمت‌ها از قبل تعدیل شده‌اند",
              }}
            />
            <p>
              ستون Close هدف مدل است. ستون AdjClose فقط برای بررسی نگهداری
              می‌شود.
            </p>
          </>
        )}
        <Notice text={error} />
        <Button
          onClick={submit}
          disabled={
            loading ||
            !symbol ||
            dates[0] > dates[1] ||
            (yahoo ? !consent : !file)
          }
        >
          {yahoo ? <Download /> : <FileUp />}
          {loading
            ? "در حال بررسی…"
            : yahoo
              ? "تأیید و دریافت از یاهو"
              : "بررسی و ثبت داده‌ها"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
export const descriptions: Record<string, string> = {
  Close: "قیمت پایانی و هدف جلسه بعد",
  Open: "قیمت بازگشایی",
  High: "بیشترین قیمت",
  Low: "کمترین قیمت",
  Volume: "حجم معاملات",
  SMA5: "میانگین ۵ جلسه",
  SMA20: "میانگین ۲۰ جلسه",
  EMA12: "میانگین نمایی ۱۲ جلسه",
  Return: "بازده روزانه",
  LogReturn: "بازده لگاریتمی",
  Momentum10: "بازده ۱۰ جلسه",
  RSI14: "قدرت نسبی با میانگین ساده ۱۴ جلسه",
  Volatility20: "انحراف معیار ۲۰ بازده لگاریتمی",
  VolumeChange: "نرخ تغییر حجم",
  Range: "دامنه روز نسبت به قیمت پایانی",
};
export function Engineering({
  data,
  columns,
  set,
}: {
  data: Point[];
  columns: string[];
  set: (cols: string[]) => void;
}) {
  const [key, pick] = useState("SMA20");
  return (
    <>
      <Panel
        title="ویژگی‌های ورودی مدل"
        action={<Badge>{fmt(columns.length)} ویژگی</Badge>}
      >
        <p>
          انتخاب‌ها در آموزش بعدی استفاده می‌شوند. ویژگی‌ها تا پایان هر جلسه
          محاسبه می‌شوند و پس از وقفه از نو شروع می‌شوند.
        </p>
        <div className="feature-grid">
          {Object.entries(descriptions).map(([k, v]) => (
            <Label className="check" key={k}>
              <Checkbox
                checked={columns.includes(k)}
                disabled={k === "Close"}
                onCheckedChange={(on) =>
                  set(
                    Object.keys(descriptions).filter((x) =>
                      x === k ? on : columns.includes(x),
                    ),
                  )
                }
              />
              <bdi>{k}</bdi>
              <small>{v}</small>
            </Label>
          ))}
        </div>
      </Panel>
      <Panel
        title="بررسی شاخص"
        action={
          <Pick
            label="شاخص"
            value={key}
            options={Object.keys(descriptions)}
            onChange={pick}
          />
        }
      >
        <Plot data={data} series={{ [key]: descriptions[key] }} />
      </Panel>
    </>
  );
}
export function History({ data, ds }: { data: Point[]; ds: Dataset }) {
  const q = ds.quality,
    [page, set] = useState(0);
  const keys = [
    "Date",
    "Open",
    "High",
    "Low",
    "Close",
    "Volume",
    ...["AdjClose", "Dividends", "StockSplits"].filter(
      (k) => data[0] && k in data[0],
    ),
  ];
  return (
    <>
      <Panel
        title="کیفیت کل مجموعه داده"
        action={
          <Badge variant="outline">
            {ds.basis === "adjusted" ? "تعدیل‌شده" : "قیمت پایانی منبع"} •{" "}
            {ds.source}
          </Badge>
        }
      >
        <div className="stats">
          {Object.entries({
            "جلسه مورد انتظار": q.sessions,
            "رکورد معتبر": q.valid,
            "جلسه مفقود": q.gaps.length,
            "رکورد تکراری": q.duplicates,
            "ناسازگاری قیمت و حجم": q.invalid.length,
            "خارج از جلسه": q.off_session.length,
          }).map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{fmt(v)}</strong>
            </div>
          ))}
        </div>
        <p>مقادیر مفقود هر ستون پیش از حذف رکوردهای نامعتبر</p>
        <div className="row">
          {Object.entries(q.missing).map(([k, v]) => (
            <Badge key={k} variant="secondary" dir="ltr">
              {k} · {fmt(v)} ({fmt((100 * v) / q.sessions)}%)
            </Badge>
          ))}
        </div>
        {q.incomplete.length > 0 && (
          <p className="dates" dir="ltr">
            {q.incomplete.join(", ")}
          </p>
        )}
        <p>
          فاصله‌ها با داده آینده پر نمی‌شوند. قیمت تعدیل‌شده می‌تواند تغییرات
          بعدی شرکت را در گذشته منعکس کند.
        </p>
      </Panel>
      <Panel
        title="داده‌های تاریخی"
        action={
          <Pager
            page={page}
            total={Math.ceil(data.length / 15)}
            onChange={set}
          />
        }
      >
        <div dir="ltr">
          <Table>
            <TableHeader>
              <TableRow>
                {keys.map((k) => (
                  <TableHead key={k}>{k}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data
                .slice()
                .reverse()
                .slice(page * 15, page * 15 + 15)
                .map((r) => (
                  <TableRow key={String(r.Date)}>
                    {keys.map((k) => (
                      <TableCell key={k}>{r[k] ?? "—"}</TableCell>
                    ))}
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </div>
      </Panel>
    </>
  );
}
