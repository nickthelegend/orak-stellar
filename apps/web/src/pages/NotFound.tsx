// 404: a cable with nothing at either end, and a way back. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Link } from "react-router-dom";
import { Page } from "../components/Shell";
import "./costs.css";

export default function NotFound() {
  return (
    <Page>
      <section className="lost">
        <img src="/art/notfound.webp" alt="" width={640} height={640} />
        <h1>Nothing plugged in here.</h1>
        <Link to="/" className="btn primary big">Back to Orak</Link>
      </section>
    </Page>
  );
}
