import { buttonVariants } from "@corex/ui/components/button";
import Link from "next/link";
import { PageHeader } from "@/components/page-head";
import { words } from "@/words";

const W = words.noPage;

export default function NotFound() {
  return (
    <>
      <PageHeader title={W.missing} description={W.missingAbout} />
      <Link href="/" className={buttonVariants({ variant: "primary" })}>
        {W.home}
      </Link>
    </>
  );
}
