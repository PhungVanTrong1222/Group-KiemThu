export function createDeliveryPoint() {
    const el = id => document.getElementById(id);
    const picker = el('address-picker');
    const address = el(picker.dataset.addressInput);
    const message = el('map-message');
    const search = el('place-query');
    const button = el('find-place');
    let map, marker, point = null, revision = 0;
    function clearPoint() {
        revision++;
        marker?.remove();
        marker = point = null;
        delete message.dataset.pinCleared;
        message.textContent = '';
    }
    address.addEventListener('input', () => {
        const hadPoint = Boolean(point) || message.dataset.pinCleared === "true";
        clearPoint();
        if (hadPoint) message.dataset.pinCleared = 'true';
        if (hadPoint) message.textContent = 'Địa chỉ đã thay đổi. Bạn có thể chọn lại vị trí trên bản đồ.';
        search.value = address.value;
    });
    function place(lat, lng) {
        revision++;
        delete message.dataset.pinCleared;
        point = [Number(lat), Number(lng)];
        if (!map) return;
        if (!marker) {
            marker = L.marker(point, {draggable:true}).addTo(map);
            marker.on('dragend', () => {
                const pos = marker.getLatLng();
                place(pos.lat, pos.lng);
            });
        }
        marker.setLatLng(point);
        message.textContent = 'Đã chọn vị trí. Bạn có thể kéo ghim để điều chỉnh.';
    }
    const deliveryPoint = {
        values: () => ({latitude:point?.[0] ?? null, longitude:point?.[1] ?? null}),
        restore: user => {
            clearPoint();
            search.value = address.value;
            if (user.latitude != null && user.longitude != null) {
                place(user.latitude, user.longitude);
                map?.setView(point, 17);
            }
        }
    };
    picker.ontoggle = () => {
        if (!picker.open) return;
        if (map) return map.invalidateSize();
        if (el('map-script')) return;
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = '/assets/vendor/leaflet/dist/leaflet.css';
        css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
        css.crossOrigin = '';
        document.head.append(css);
        const script = document.createElement('script');
        script.id = 'map-script';
        script.src = '/assets/vendor/leaflet/dist/leaflet.js';
        script.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
        script.crossOrigin = '';
        button.disabled = true;
        script.onerror = () => {
            message.textContent = 'Bản đồ chưa sẵn sàng. Bạn vẫn có thể lưu địa chỉ bằng chữ.';
            script.remove();
        };
        script.onload = () => {
            map = L.map('delivery-map').setView(point || [16.05,108.2],point ? 17 : 5);
            L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
                attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19
            }).addTo(map);
            map.on('click', e=>place(e.latlng.lat,e.latlng.lng));
            if (point) place(...point);
            button.disabled = false;
        };
        document.head.append(script);
        search.value = address.value;
    };
    el('clear-place').onclick = () => {
        clearPoint();
        message.textContent = 'Đã bỏ ghim. Lưu thông tin để xác nhận.';
    };
    search.addEventListener('input', () => {
        revision++;
        message.textContent = '';
    });
    search.onkeydown = e => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); button.click(); }
    };
    button.onclick = async () => {
        const query = search.value.trim();
        if (!map || button.disabled) return;
        if (!query) {
            message.textContent = 'Nhập địa chỉ cần tìm hoặc chọn vị trí trên bản đồ.';
            search.focus();
            return;
        }
        const started = ++revision;
        message.textContent = 'Đang tìm địa chỉ…';
        button.disabled = true;
        try {
            const params = new URLSearchParams({q:query,countrycodes:'vn',limit:1,format:'jsonv2'});
            const response = await fetch('https://nominatim.openstreetmap.org/search?'+params);
            if (!response.ok) throw new Error();
            const [result] = await response.json();
            if (started !== revision) return;
            if (!result) { message.textContent = 'Chưa tìm thấy. Bạn có thể chọn trực tiếp trên bản đồ.'; return; }
            place(result.lat,result.lon);
            map.setView(point,16);
            message.textContent = result.display_name + '. Kiểm tra lại địa chỉ bằng chữ trước khi lưu.';
            if (!address.value.trim()) {
                address.value = result.display_name.slice(0, 500);
                address.classList.remove('is-invalid');
                address.dispatchEvent(new Event('change', {bubbles: true}));
            }
        } catch {
            if (started !== revision) return;
            message.textContent = 'Chưa tìm được vị trí. Bạn vẫn có thể nhập địa chỉ bằng chữ.';
        } finally {
            setTimeout(()=>button.disabled=false,1500);
        }
    };

    return deliveryPoint;
}
