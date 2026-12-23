import { QrCode } from "@corex/product/components/qr-code";

/** What an usher scans. The number is there for when a camera cannot. */
export function MyCard({ link, number, name }: { link: string; number: string; name?: string }) {
  return (
    <section
      aria-label="My card"
      className="flex flex-col items-center gap-1 rounded-2xl bg-primary-dark px-4 py-5 text-center text-white"
    >
      <QrCode text={link} label={`QR code of ${number}`} className="mb-2 w-full max-w-52" />
      {name ? <p className="font-semibold break-words">{name}</p> : null}
      <p className="font-display text-2xl font-extrabold">{number}</p>
      <p className="text-[15px] text-white/85">Show this to the usher at the door</p>
    </section>
  );
}
