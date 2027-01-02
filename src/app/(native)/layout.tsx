import "./native.css";

export default function NativeLayout({ children }: { children: React.ReactNode }) {
  return <div className="native-app">{children}</div>;
}
