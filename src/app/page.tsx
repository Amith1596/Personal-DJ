// import Image from "next/image";
import SiteNav from '@/components/SiteNav';
import TwoTrackUploader from '@/components/TwoTrackUploader';


export default function Home() {
  return (
    <div className="min-h-screen">
      <div className="mx-auto flex max-w-6xl justify-center px-4 pt-4"><SiteNav here="/" /></div>
      <TwoTrackUploader />
    </div>
  );
}
