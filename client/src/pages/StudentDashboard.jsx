import { useState } from "react";
import Layout from "../components/Layout";
import QueriesPanel from "../components/QueriesPanel";

export default function StudentDashboard() {
  const [openId, setOpenId] = useState(null);
  return (
    <Layout title="Student Dashboard"
      onNotificationClick={(n) => { if (n.type.startsWith("QUERY_")) setOpenId(n.ref_id); }}>
      <QueriesPanel openId={openId} onOpened={() => setOpenId(null)} />
    </Layout>
  );
}
