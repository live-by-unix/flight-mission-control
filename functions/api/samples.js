// Sample flight list — verified at request time by the client before use.
// These are common transatlantic/intercontinental services likely to be active.
export function onRequestGet() {
  return new Response(JSON.stringify({
    samples: [
      { flight: 'DL452', label: 'Delta SFO→JFK', route: 'SFO-JFK' },
      { flight: 'AA100', label: 'American LHR→JFK', route: 'LHR-JFK' },
      { flight: 'BA117', label: 'British Airways LHR→JFK', route: 'LHR-JFK' },
      { flight: 'UA875', label: 'United LHR→EWR', route: 'LHR-EWR' },
      { flight: 'VS26', label: 'Virgin Atlantic LHR→JFK', route: 'LHR-JFK' },
      { flight: 'EK203', label: 'Emirates DXB→JFK', route: 'DXB-JFK' },
      { flight: 'NH7', label: 'ANA HND→JFK', route: 'HND-JFK' },
      { flight: 'QF11', label: 'Qantas LAX→SYD', route: 'LAX-SYD' },
      { flight: 'AC2', label: 'Air Canada YYZ→LHR', route: 'YYZ-LHR' },
      { flight: 'AF7', label: 'Air France CDG→JFK', route: 'CDG-JFK' },
      { flight: 'B620', label: 'JetBlue LHR→JFK', route: 'LHR-JFK' },
      { flight: 'UA949', label: 'United LHR→SFO', route: 'LHR-SFO' },
    ],
    note: 'Sample flights are looked up live — they may be inactive or completed. The app will report actual status.',
  }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600' },
  });
}
