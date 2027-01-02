"use client";

import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import "../(native)/native.css";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@jianlian.local");
  const [password, setPassword] = useState("admin12345");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await signIn("credentials", { email, password, redirect: false });
    setLoading(false);
    if (res?.error) {
      setError("邮箱或密码不正确");
      return;
    }
    router.push("/home");
    router.refresh();
  }

  return (
    <div className="login-desk">
      <form onSubmit={onSubmit} className="login-sheet">
        <img src="/mark.svg" alt="" width={44} height={44} />
        <div className="login-brand">建联</div>
        <p className="login-lead">先处理该回的，再开新的建联。点头才发出。</p>
        <label htmlFor="login-email">邮箱</label>
        <input
          id="login-email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
        />
        <label htmlFor="login-password">密码</label>
        <input
          id="login-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          required
        />
        {error ? <p className="login-error">{error}</p> : null}
        <button className="btn primary" type="submit" disabled={loading}>
          {loading ? "登录中…" : "进入建联台"}
        </button>
        <p className="login-fine">账号由管理员开通。默认管理员 admin@jianlian.local / admin12345</p>
      </form>
    </div>
  );
}
