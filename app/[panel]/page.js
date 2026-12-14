import { notFound } from "next/navigation";
import Portal from "../page.js";

const names = ["services", "estimate", "survey", "track", "customer", "picker", "main", "admin"];

export const dynamicParams = false;
export function generateStaticParams() {
  return names.map(panel => ({panel}));
}

export default async function PanelPage({ params }) {
  const {panel} = await params;
  if (!names.includes(panel)) notFound();
  return <Portal />;
}
