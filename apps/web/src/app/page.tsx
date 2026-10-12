"use client";

import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

interface Me {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

export default function Home() {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_URL}/auth/me`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => setUser(body?.data ?? null))
      .finally(() => setLoading(false));
  }, []);

  async function logout() {
    await fetch(`${API_URL}/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
    setUser(null);
  }

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <p>Loading...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4">
      {user ? (
        <>
          <p>
            Logged in as <strong>{user.name ?? user.email}</strong> ({user.email})
          </p>
          <Button onClick={logout}>Log out</Button>
        </>
      ) : (
        <a href={`${API_URL}/auth/google`} className={buttonVariants()}>
          Continue with Google
        </a>
      )}
    </div>
  );
}
