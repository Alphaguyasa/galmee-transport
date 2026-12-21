import { GalmeeWordmark } from "./brand";
import { cn } from "@/lib/utils";

export type ReceiptLine = { name: string; qty: string; amount: string };

/** Roll width in millimetres: 58 (small Bluetooth printers) or 80 (desk printers). */
export type ReceiptWidth = 58 | 80;

/**
 * A 58 mm (or 80 mm) receipt, on screen and in print: tenant header, dashed rules, item
 * lines, tabular totals, the Ethiopian date. All strings arrive as props.
 * Printing uses the global `.receipt-58` / `.receipt-80` print rules.
 */
export function ReceiptPreview({
  tenantName,
  title,
  dateLabel,
  details,
  lines,
  totals,
  footer,
  extra,
  paper = 58,
  className,
}: {
  tenantName: string;
  title: string;
  /** Already-formatted Ethiopian date. */
  dateLabel: string;
  /** Optional lines under the header: receipt number, customer, reference. */
  details?: string[];
  lines: ReceiptLine[];
  /** e.g. total, paid, change — the last entry is set bold. */
  totals: { label: string; amount: string }[];
  footer?: string;
  /** Printed between the totals and the footer, e.g. a signature line. */
  extra?: React.ReactNode;
  /** Roll width in millimetres: 58 (small Bluetooth printers) or 80 (desk printers). */
  paper?: ReceiptWidth;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "receipt-paper mx-auto max-w-full border bg-white p-3 text-black",
        paper === 80 ? "receipt-80 w-[80mm] text-sm" : "receipt-58 w-[58mm] text-[0.8125rem]",
        className,
      )}
      data-width={paper}
    >
      <div className="grid justify-items-center gap-0.5 text-center">
        <p className="text-base font-bold break-words">{tenantName}</p>
        <p>{title}</p>
        <p className="num">{dateLabel}</p>
      </div>
      {details?.length ? (
        <div className="mt-2 grid gap-0.5">
          {details.map((d, i) => (
            <p key={i} className="num break-words">
              {d}
            </p>
          ))}
        </div>
      ) : null}
      <hr className="my-2 border-t border-dashed border-black" />
      <table className="w-full">
        <tbody>
          {lines.map((line, i) => (
            <tr key={i} className="align-top">
              <td className="pr-1 break-words">{line.name}</td>
              <td className="num pr-1 text-right whitespace-nowrap">{line.qty}</td>
              <td className="num text-right whitespace-nowrap">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <hr className="my-2 border-t border-dashed border-black" />
      <table className="w-full">
        <tbody>
          {totals.map((row, i) => (
            <tr key={i} className={i === totals.length - 1 ? "font-bold" : undefined}>
              <td className="pr-1 break-words">{row.label}</td>
              <td className="num text-right whitespace-nowrap">{row.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {extra ? (
        <>
          <hr className="my-2 border-t border-dashed border-black" />
          {extra}
        </>
      ) : null}
      <hr className="my-2 border-t border-dashed border-black" />
      <div className="grid justify-items-center gap-0.5 text-center">
        {footer ? <p className="break-words">{footer}</p> : null}
        <GalmeeWordmark className="text-[0.8125rem]" />
      </div>
    </div>
  );
}
