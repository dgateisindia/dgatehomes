import React from 'react';
import Container from '../common/Container';
import { CONTACT } from '../../config/contact';

const OFFICE_MAP_EMBED =
  'https://www.google.com/maps/embed?pb=!1m14!1m8!1m3!1d27059.264496014788!2d77.56900890366938!3d13.003795463020722!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3bae162e8b50b57d%3A0x16b806749890e6a9!2sJP%20Royale%20Complex!5e1!3m2!1sen!2sus!4v1796624597423!5m2!1sen!2sus';

export default function OfficeLocation() {
  return (
    <section
      aria-labelledby="office-heading"
      style={{
        padding: '3rem 0',
        background: 'var(--color-brand-beige)'
      }}
    >
      <Container>
        <h2
          id="office-heading"
          style={{
            color: 'var(--color-brand-navy)',
            fontSize: 'clamp(1.5rem, 3vw, 2.25rem)',
            marginBottom: '0.75rem'
          }}
        >
          Visit Our Office
        </h2>

        <p>{CONTACT.address}</p>

        <p style={{ margin: '0.5rem 0' }}>
          {CONTACT.supportHours}
        </p>

        <a
          href={CONTACT.getMapsUrl()}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: 'var(--color-brand-navy)',
            fontWeight: 700,
            textDecoration: 'underline'
          }}
        >
          Get Directions on Google Maps
        </a>

        <iframe
          title="Dgate Homes Office - JP Royale Complex"
          src={OFFICE_MAP_EMBED}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          style={{
            display: 'block',
            width: '100%',
            height: 'clamp(280px, 40vw, 400px)',
            border: 0,
            borderRadius: '16px',
            marginTop: '1.25rem'
          }}
        />
      </Container>
    </section>
  );
}