"use client";
import React from 'react'
import { useRouter } from "next/navigation";
    
function Buttons() {
    const router = useRouter();
  return (
    <div className="flex items-center gap-2">
        <button onClick={() => router.push("/auth/login")} className=" bg-blue-500 text-white px-4 py-2 rounded-md">Login</button>
        <button onClick={() => router.push("/auth/signup")} className=" bg-green-500 text-white px-4 py-2 rounded-md">Register</button>
      </div>
  )
}

export default Buttons