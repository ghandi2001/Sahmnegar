import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Download } from "lucide-react";
import {
  useData,
  Panel,
  Plot,
  Pick,
  Notice,
  Blank,
  fmt,
  usd,
  mode,
  modes,
  runName,
  disclaimer,
  type Score,
  type Run,
  type Point,
} from "./shared";
import type { Range } from "./Market";

type Result = Score & { name: string };
type Comparison = { rows: Point[]; scores: Result[] };
type Group = {
  id: string;
  symbol: string;
  basis: string;
  start: string;
  end: string;
  scores: Result[];
};
const regimes = {
  all: "همه نوسانات",
  low: "نوسان کم",
  mid: "نوسان متوسط",
  high: "نوسان زیاد",
  unknown: "نامشخص",
};
const names: Record<string, string> = {
  Persistence: "مدل مبنا",
  RNN: "RNN",
  LSTM: "LSTM",
};
export function Scores({ data }: { data: Result[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {[
            "مدل",
            "نمونه",
            "MAE",
            "RMSE",
            "NRMSE",
            "دقت جهت",
            "جهت غیرصفر",
            "بهبود RMSE",
            "زیر ۵ دلار",
          ].map((h) => (
            <TableHead key={h}>{h}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.map((s) => (
          <TableRow key={s.name}>
            <TableCell>{names[s.name]}</TableCell>
            <TableCell>{fmt(s.n)}</TableCell>
            <TableCell dir="ltr">{usd(s.mae)}</TableCell>
            <TableCell dir="ltr">{usd(s.rmse)}</TableCell>
            {[s.nrmse, s.direction, s.coverage, s.skill].map((n, i) => (
              <TableCell key={i} dir="ltr">
                {n == null ? "—" : fmt(n) + "٪"}
              </TableCell>
            ))}
            <TableCell>
              <Badge variant="secondary">{s.under5 ? "بله" : "خیر"}</Badge>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
export function Forecast({ runs }: { runs: Run[] }) {
  const choices = runs.filter((r) => r.forecast);
  const [id, set] = useState("");
  const run = choices.find((r) => r.id === id) || choices[0],
    f = run?.forecast;
  return (
    <Panel
      title="پیش‌بینی روز معاملاتی بعد"
      action={
        run && (
          <Pick
            label="آزمایش"
            options={Object.fromEntries(choices.map((r) => [r.id, runName(r)]))}
            value={run.id}
            onChange={set}
          />
        )
      }
    >
      {f ? (
        <>
          <p>
            بر اساس آخرین جلسه ثبت‌شده در نسخه انتخابی داده • این تاریخ ممکن است
            در گذشته باشد.
          </p>
          <div className="stats">
            {[
              ["آخرین جلسه", f.origin],
              ["تاریخ پیش‌بینی", f.date],
              ["قیمت پایانی و مدل مبنا", usd(f.previous)],
              ["پیش‌بینی " + run.config.model, usd(f.predicted)],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong dir="ltr">{v}</strong>
              </div>
            ))}
          </div>
        </>
      ) : (
        <Blank title="پیش‌بینی در دسترس نیست">
          مدل آزمون نهایی و توالی کامل در انتهای داده لازم است.
        </Blank>
      )}
      <Notice text={disclaimer} />
    </Panel>
  );
}
export function Evaluation({
  runs,
  range,
  report,
  version,
}: {
  runs: Run[];
  range: Range;
  report: boolean;
  version: string;
}) {
  const complete = runs.filter((r) => r.status === "completed");
  const [method, setMode] = useState(complete[0]?.config.mode || "test"),
    [regime, select] = useState("all");
  const [picked, set] = useState<Record<string, string>>({});
  const active = complete.filter((r) => r.config.mode === method);
  const byModel = ["RNN", "LSTM"]
    .map((name) => active.filter((r) => r.config.model === name))
    .filter((rs) => rs.length);
  const selected = byModel
    .map((rs) => picked[rs[0].config.model] || rs[0].id)
    .filter((id) => id !== "skip");
  const [alignment, align] = useState("false");
  const query = new URLSearchParams({
    start: range[0],
    end: range[1],
    regime,
    mode: method,
  });
  const { data, error } = useData<Comparison>(
    !report && selected.length
      ? "compare?ids=" + selected.join(",") + "&" + query
      : "",
  );
  const groups = useData<Group[]>(
    report
      ? "portfolio?" + query + "&shared=" + alignment + "&v=" + version
      : "",
  );
  const lines = Object.fromEntries(
    selected
      .map((id) => active.find((r) => r.id === id)?.config.model)
      .filter(Boolean)
      .map((m) => [String(m), String(m)]),
  );
  const [view, changeView] = useState("signed");
  const residuals = data?.rows.map((row) =>
    Object.fromEntries([
      ["date", row.date],
      ...Object.keys(lines).map((m) => [
        m,
        Number(row.actual) - Number(row[m]),
      ]),
    ]),
  );
  const errors = residuals || [];
  const models = Object.keys(lines);
  const limit = Math.max(
    0.001,
    ...errors.flatMap((r) => models.map((m) => Math.abs(Number(r[m])))),
  );
  const bins: Point[] = Array.from({ length: 15 }, (_, i) => ({
    date: (((i - 7) * 2 * limit) / 15).toPrecision(3),
    ...Object.fromEntries(models.map((m) => [m, 0])),
  }));
  const absolute = errors.map((r) => {
    const row: Point = { date: r.date };
    for (const model of models) {
      const n = Number(r[model]);
      row[model] = Math.abs(n);
      const bin =
        bins[
          Math.max(
            0,
            Math.min(14, Math.floor(((n + limit) * 15) / (2 * limit))),
          )
        ];
      bin[model] = Number(bin[model]) + 1;
    }
    return row;
  });
  return (
    <>
      <Panel
        title={report ? "گزارش عملکرد همه نمادها" : "مقایسه عملکرد مدل‌ها"}
        action={
          <div className="row">
            <Pick
              label="روش ارزیابی"
              value={method}
              options={modes}
              onChange={(v) => {
                setMode(v);
                set({});
              }}
            />
            <Pick
              label="نوسانات بازار"
              value={regime}
              options={regimes}
              onChange={select}
            />
          </div>
        }
      >
        {!report && (
          <div className="row">
            {byModel.map((rs) => {
              const name = rs[0].config.model;
              return (
                <Pick
                  key={name}
                  label={name}
                  options={{
                    ...Object.fromEntries(rs.map((r) => [r.id, runName(r)])),
                    skip: "حذف " + name,
                  }}
                  value={picked[name] || rs[0].id}
                  onChange={(v) => set({ ...picked, [name]: v })}
                />
              );
            })}
          </div>
        )}
        <p>
          قیمت‌ها پس از بازگردانی مقیاس به دلار گزارش می‌شوند. مبنا آخرین قیمت
          پایانی است. دقت جهت شامل سه حالت رشد، افت و بدون تغییر است. نوسان ۲۰
          جلسه اخیر با صدک‌های ۲۵ و ۷۵ آموزش سنجیده می‌شود.
        </p>
        <Notice text={error || groups.error} />
        {!report &&
          (data?.scores.length ? (
            <>
              <Scores data={data.scores} />
              <p>
                MAE میانگین قدر مطلق خطاست. RMSE به خطاهای بزرگ وزن بیشتری
                می‌دهد. بهبود مثبت یعنی خطای کمتر از مبنا. آستانه ۵ دلار روی
                سهام ارزان‌تر سهم بزرگ‌تری از قیمت است.
              </p>
            </>
          ) : (
            !error && (
              <Blank title="نتیجه‌ای در این محدوده وجود ندارد">
                روش ارزیابی، نماد و بازه زمانی را بررسی کنید یا یک آزمایش اجرا
                کنید.
              </Blank>
            )
          ))}
        {report && (
          <Pick
            label="هم‌ترازی زمان"
            value={alignment}
            options={{
              false: "همه تاریخ‌های هر آزمایش",
              true: "فقط تاریخ‌های مشترک همه آزمایش‌ها",
            }}
            onChange={align}
          />
        )}
        {report && (
          <p>
            هر آزمایش با مبنای خودش مقایسه می‌شود. برای مقایسه نمادها به بازه
            مشترک، مبنای قیمت و NRMSE نسبت به میانگین قیمت واقعی توجه کنید.
            پرونده دانلودی کل دوره آزمایش را پوشش می‌دهد.
          </p>
        )}
      </Panel>
      {report &&
        (groups.data?.length ? (
          groups.data.map((g) => (
            <Panel
              key={g.id}
              title={g.symbol + " • " + g.id.slice(0, 6)}
              action={
                <div className="row">
                  <Button variant="outline" asChild>
                    <a href={"/api/runs/" + g.id + "/report"}>
                      <Download />
                      گزارش علمی
                    </a>
                  </Button>
                  <Button variant="outline" asChild>
                    <a download={g.id + ".json"} href={"/api/runs/" + g.id}>
                      JSON
                    </a>
                  </Button>
                </div>
              }
            >
              <p>
                {mode(method)} •{" "}
                {g.basis === "close" ? "قیمت پایانی منبع" : "تعدیل‌شده"} •{" "}
                <bdi>
                  {g.start} — {g.end}
                </bdi>
              </p>
              <Scores data={g.scores} />
            </Panel>
          ))
        ) : (
          <Blank>برای گزارش به یک آزمایش کامل نیاز است.</Blank>
        ))}
      {!!data?.rows.length && (
        <>
          <Panel title="قیمت واقعی و قیمت پیش‌بینی‌شده">
            <Plot
              data={data.rows}
              x="date"
              series={{ actual: "قیمت واقعی", ...lines, previous: "مدل مبنا" }}
            />
          </Panel>
          <Panel
            title="میزان خطا"
            action={
              <Pick
                label="نوع خطا"
                value={view}
                onChange={changeView}
                options={{
                  signed: "خطای علامت‌دار",
                  abs: "قدر مطلق خطا",
                  hist: "توزیع خطا",
                }}
              />
            }
          >
            <p>
              {view === "hist"
                ? "تعداد پیش‌بینی‌ها در ۱۵ بازه مساوی خطای دلاری حول صفر"
                : view === "abs"
                  ? "اندازه خطا به دلار در هر جلسه معاملاتی"
                  : "قیمت واقعی منهای پیش‌بینی • مقدار مثبت یعنی برآورد کمتر از قیمت واقعی."}
            </p>
            <Plot
              data={view === "hist" ? bins : view === "abs" ? absolute : errors}
              x="date"
              series={lines}
              zero={view === "signed"}
              bar={view !== "signed"}
            />
          </Panel>
        </>
      )}
    </>
  );
}
