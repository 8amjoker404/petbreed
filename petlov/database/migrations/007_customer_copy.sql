UPDATE content_pages
SET title = 'About Petlov',
    body = 'Petlov brings animal discovery, everyday essentials, and trusted care services together in one place. Our goal is to make every step of welcoming and caring for an animal more thoughtful, informed, and convenient.\n\nPetlov care records help owners keep important details together. They do not replace official veterinary or government documents.'
WHERE slug = 'about' AND locale = 'en';

UPDATE content_pages
SET title = 'Payments',
    body = 'Available payment methods depend on your country and the type of purchase. The options shown at checkout reflect what is currently available for your location.\n\nCryptocurrency payments are confirmed only after the payment service verifies the transaction. A payment is not complete based on a screenshot or a reference entered by a customer.\n\nAny test payment clearly identified as a test does not transfer real funds.'
WHERE slug = 'payments' AND locale = 'en';
