import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import {
  CartesianGrid,
  Line,
  Bar,
  ComposedChart,
  XAxis,
  YAxis,
  ReferenceLine,
} from "recharts";
import { Blank, type Point } from "./shared";
const palette = ["#52dfbd", "#7fa7ff", "#c39af7", "#edb560", "#f1838f"];
export default function DataChart({
  data,
  series,
  x = "Date",
  bar = false,
  zero = false,
  best,
}: {
  data: Point[];
  series: Record<string, string>;
  x?: string;
  bar?: boolean;
  zero?: boolean;
  best?: number;
}) {
  const config = Object.fromEntries(
    Object.entries(series).map(([key, label], i) => [
      key,
      {
        label,
        color:
          (
            {
              actual: "#e4e4e7",
              RNN: "#78a5ff",
              LSTM: "#bf9bff",
              previous: "#eebb61",
            } as Record<string, string>
          )[key] || palette[i % 5],
      },
    ]),
  );
  if (!data.length) return <Blank />;
  return (
    <>
      <div className="legend">
        {Object.entries(config).map(([k, v]) => (
          <span key={k}>
            <i style={{ background: v.color }} />
            {v.label}
          </span>
        ))}
      </div>
      <div dir="ltr">
        <ChartContainer config={config} className="h-64 w-full">
          <ComposedChart
            data={data}
            margin={{ right: 12, left: 0, bottom: 0, top: 10 }}
          >
            <CartesianGrid vertical={false} strokeDasharray="4 5" />
            <XAxis
              dataKey={x}
              minTickGap={36}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              width={62}
              tickFormatter={(n) =>
                Intl.NumberFormat("en", {
                  notation: "compact",
                  maximumFractionDigits: 3,
                }).format(n)
              }
              domain={bar ? [0, "auto"] : ["auto", "auto"]}
              axisLine={false}
              tickLine={false}
            />
            <ChartTooltip content={<ChartTooltipContent />} />
            {zero && (
              <ReferenceLine ifOverflow="extendDomain" y={0} stroke="#aaa" />
            )}
            {best && (
              <ReferenceLine x={best} stroke="#faa" strokeDasharray="5 5" />
            )}
            {Object.keys(config).map((k, i) =>
              bar ? (
                <Bar
                  key={k}
                  dataKey={k}
                  fill={config[k].color}
                  isAnimationActive={false}
                />
              ) : (
                <Line
                  key={k}
                  dataKey={k}
                  dot={data.length <= 5}
                  stroke={config[k].color}
                  strokeWidth={2}
                  strokeDasharray={["", "7 3", "3 3", "9 4"][i]}
                  isAnimationActive={false}
                />
              ),
            )}
          </ComposedChart>
        </ChartContainer>
      </div>
    </>
  );
}
