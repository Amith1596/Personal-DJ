import SiteNav from "@/components/SiteNav";
import ManualMixer from "@/components/manual/ManualMixer";

export default function ManualPage() {
  return (
    <div className="min-h-screen py-8">
      <div className="mb-6 flex justify-center"><SiteNav here="/manual" /></div>
      <ManualMixer />
    </div>
  );
}
