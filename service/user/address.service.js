import Address from "../../models/Address.js"; 

const normalize = (str = "") =>
  str.toString().trim().toLowerCase().replace(/\s+/g, " ");

const isDuplicateAddress = async (
  userId,
  { fullName, phone, street, city, state, pincode, country },
  excludeId = null
) => {
  const candidates = await Address.find({
    user: userId,
    pincode,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  });

  return candidates.some(
    (addr) =>
      normalize(addr.fullName) === normalize(fullName) &&
      normalize(addr.phone) === normalize(phone) &&
      normalize(addr.street) === normalize(street) &&
      normalize(addr.city) === normalize(city) &&
      normalize(addr.state) === normalize(state) &&
      normalize(addr.country) === normalize(country)
  );
};

async function checkDuplicateAddress() {
  const fullName = document.getElementById('fullName').value.trim();
  const phone = document.getElementById('phone').value.trim();
  const street = document.getElementById('street').value.trim();
  const city = document.getElementById('city').value.trim();
  const state = document.getElementById('state').value.trim();
  const pincode = document.getElementById('pincode').value.trim();
  const country = document.getElementById('country').value.trim();

  if (!fullName || !phone || !street || !city || !state || !pincode || !country) {
    return true;
  }

  try {
    const response = await fetch('/check-duplicate-address', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, phone, street, city, state, pincode, country })
    });

    const data = await response.json();

    if (data.exists) {
      const msg = data.message || 'This address already exists in your address book.';

      duplicateErrorText.textContent = msg;
      duplicateError.classList.add('show');

      if (!duplicateError.dataset.alerted) {
        duplicateError.dataset.alerted = "1";
        Swal.fire({
          icon: 'error',
          title: 'Duplicate Address',
          text: msg,
          background: '#0f0f1a',
          color: '#f1f1f1',
          confirmButtonColor: '#d4af37'
        });
      }

      return false;
    } else {
      duplicateError.classList.remove('show');
      delete duplicateError.dataset.alerted; 
      return true;
    }
  } catch (error) {
    console.error('Duplicate check error:', error);
    return true;
  }
}

export { normalize, isDuplicateAddress, checkDuplicateAddress };