import Image from "next/image";
import Link from "next/link";
export default function Home() {
  return (
    <div className="flex items-center justify-between p-4">
      <Image src="/next.svg" alt="Logo" width={100} height={100} />
      <nav className="flex items-center gap-4">
        <li>Home</li>
        <li>About</li>
        <li>Contact</li>
      </nav>
      <div className="flex items-center gap-2">
        <button className=" bg-blue-500 text-white px-4 py-2 rounded-md">Login</button>
        <Link
          href="/register"
          className="bg-green-500 text-white px-4 py-2 rounded-md"
        >
          Register
        </Link>
      </div>
    </div>
  );
}
