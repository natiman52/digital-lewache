"use client";

import { useState } from "react";
import { signUp } from "@/lib/auth-client";

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const handleRegister = async (e) => {
    e.preventDefault();

    setError("");

    if (password !== confirmPassword) {
        setError("Passwords do not match");
        return;
    }

    setLoading(true);

    try {
      const { error } = await signUp.email({
        name,
        email,
        password,
      });

      if (error) {
        setError(error.message);
        return;
      }

      alert("Registration successful!");
    } catch (err) {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
 };
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <div className="w-full max-w-md bg-white p-8 rounded-lg shadow-md">
        <h1 className="text-2xl font-bold text-center mb-6">
          Create an Account
        </h1>

        <form onSubmit={handleRegister} className="space-y-4">
            <div>
                <label className="block mb-1 font-medium">Full Name</label>
                <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full border p-2 rounded-md"
                required
               />
            </div>

            <div>
               <label className="block mb-1 font-medium">Email</label>
               <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                className="w-full border p-2 rounded-md"
                required
               />
            </div>

            <div>
               <label className="block mb-1 font-medium">Password</label>
               <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a password"
                className="w-full border p-2 rounded-md"
                required
               />
            </div>

            <div>
               <label className="block mb-1 font-medium">Confirm Password</label>
               <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm your password"
                className="w-full border p-2 rounded-md"
                required
               />
            </div>
            {error && (
                <p className="text-red-500 text-sm">
                    {error}
                </p>
            )}

            <button
             type="submit"
             disabled={loading}
             className="w-full bg-green-500 text-white py-2 rounded-md hover:bg-green-600 disabled:opacity-50"
            >
            {loading ? "Creating Account..." : "Register"}
            </button>
        </form>
      </div>
    </div>
  );
}