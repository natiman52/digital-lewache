import Image from "next/image";
import Buttons from "@/components/butons";

export default function Home() {
  return (
    <div className="flex items-center justify-between p-4">
      <Image src="/next.svg" alt="Logo" width={100} height={100} />
      <nav className="flex items-center gap-4">
        <li>Home</li>
        <li>About</li>
        <li>Contact</li>
      </nav>
      <Buttons />
    </div>
  );
}

