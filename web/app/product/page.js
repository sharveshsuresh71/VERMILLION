import Product3D from "@/components/Product3D";

export const metadata = { title: "The Vermillion hub · Vermillion", description: "A 3D look at the Vermillion hub: record, approve and run web workflows." };

export default function ProductPage() {
  return (
    <main className="product">
      <section className="product-hero">
        <p className="eyebrow"><b>The hub</b> AI workflow agent</p>
        <h1>Built to sit<br />on your desk.</h1>
        <p className="lede">Drag to orbit the hub. Its red ring pulses while a run is active, and the glass core glows when the agent is working. Gated steps wait behind approval.</p>
      </section>
      <Product3D />
      <ul className="product-specs">
        <li><b>Approval</b><span>Per step, bound to the exact values shown</span></li>
        <li><b>Runs</b><span>On demand or on a schedule, screenshot after each step</span></li>
        <li><b>Audit</b><span>Every start, approval and rerun is logged</span></li>
      </ul>
    </main>
  );
}
