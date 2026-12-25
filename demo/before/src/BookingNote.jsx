export function BookingNote({ booking }) {
  return <div dangerouslySetInnerHTML={{ __html: booking.note }} />;
}
