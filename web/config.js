// Local dev server uses /api; the hosted site uses the deployed AWS API.
window.KOHRA_API = location.hostname === 'localhost' ? '/api' : 'https://qedbslep8e.execute-api.ap-south-1.amazonaws.com';
