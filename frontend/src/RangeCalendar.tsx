import { Calendar } from "@/components/ui/calendar";
import { format, parseISO } from "date-fns";
import { faIR } from "date-fns/locale";
import type { Range } from "./Market";
export default function RangeCalendar({
  value,
  set,
  today,
}: {
  value: Range;
  set: (v: Range) => void;
  today: string;
}) {
  return (
    <Calendar
      locale={faIR}
      formatters={{
        formatMonthDropdown: (date) =>
          date.toLocaleString("fa-IR-u-ca-gregory", { month: "long" }),
        formatYearDropdown: (date) => String(date.getFullYear()),
      }}
      dir="rtl"
      mode="range"
      captionLayout="dropdown"
      defaultMonth={parseISO(value[0])}
      startMonth={new Date(1990, 0)}
      endMonth={new Date()}
      disabled={{ after: parseISO(today) }}
      selected={{ from: parseISO(value[0]), to: parseISO(value[1]) }}
      onSelect={(r) => {
        if (r?.from)
          set([
            format(r.from, "yyyy-MM-dd"),
            format(r.to || r.from, "yyyy-MM-dd"),
          ]);
      }}
    />
  );
}
