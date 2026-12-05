import React from 'react';
import { Link } from 'react-router-dom';
import Container from '../components/common/Container';
export default function NotFoundPage() {
  return <Container><section className="py-24 text-center">
    <h1 className="text-3xl font-bold">Page Not Found</h1>
    <p className="my-5">The page you requested is unavailable.</p>
    <Link className="underline" to="/properties">Explore Properties</Link>
  </section></Container>;
}
