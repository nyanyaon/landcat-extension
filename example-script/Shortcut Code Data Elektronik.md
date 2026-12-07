# Scroll Function
```javascript
//declare divToListen is global object that contain fire load data

(function loop() {
    let startTime = performance.now()
    if (!hasReachedEndOfInfiniteScroll && !inCallback) {
        console.log("scroolling")
        console.log(hasReachedEndOfInfiniteScroll)
        console.log(inCallback)
        window.scrollTo(0, document.body.scrollHeight)
    }
    let endTime = performance.now()
    const delay = endTime - startTime
    if(hasReachedEndOfInfiniteScroll) return
    setTimeout(() => {
        loop()
    }, delay)
})()
```
# Variables
```css
#listhakplaceholder > tr
```
# Function 
## Download SU and BT Link
```js
var arrData = []
var limit = 2000
var offset = 0
var totalData = 0
var idDesa = ''
var namaDesa = ''

const DetailDesaEl = document.querySelector("#detaildesa");
for(const desa of DetailDesaEl.children) {
    idDesa = desa.children[1].innerText.trim();
    namaDesa = desa.children[2].innerText.trim();
	totalData = Number.parseInt(desa.children[3].innerText.replaceAll('.', ''));

	while(totalData > 0) {
		const response = await fetch('https://aplikasi.atrbpn.go.id/dashboard/dataelektronik/SiapElektronik/DataSERTEL', {
		  method: 'POST',
		  headers: {
		    'Content-Type': 'application/json',
		  },
		  body: JSON.stringify({
		    desaid: idDesa,
		    limit: limit,
		    offset: offset,
		  })
		});
		
		const dataJson = await response.json();
		arrData.push(...dataJson.data);

		totalData = totalData - limit;
		offset = offset + limit;
	}

	let link = document.createElement('a');
	link.download = `DataSertel_Kel ${namaDesa}.json`;
	
	let blob = new Blob([JSON.stringify(arrData)], {type: 'application/json'});
	arrData = [];
	offset = 0;
	
	link.href = URL.createObjectURL(blob);
	
	link.click();
	
	URL.revokeObjectURL(link.href);
}
```

```js
fetch("https://aplikasi.atrbpn.go.id/dokumen/tekstual/DokumenHak/DaftarDokumenHak", {
  "headers": {
    "accept": "*/*",
    "accept-language": "en-GB,en;q=0.9,en-US;q=0.8,id;q=0.7",
    "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
    "sec-ch-ua": "\"Not)A;Brand\";v=\"8\", \"Chromium\";v=\"138\", \"Microsoft Edge\";v=\"138\"",
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": "\"Windows\"",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin"
  },
  "referrer": "https://aplikasi.atrbpn.go.id/dokumen/tekstual/DokumenHak/HakAtasTanah",
  "body": "inputwilayah.SelectedPropinsi=f129f6380b504db3abaa95757a29c92409&inputwilayah.SelectedKabupaten=fdadc5a42e3f46f5be40a69ef19603e5&inputwilayah.SelectedKecamatan=b940ba49158d4c52ac82bc9eeae9501f&inputwilayah.SelectedDesa=bed426e97f75447e92e051fdde1cb528&HatEl=false&TipeHak=1&NomorHak=&NibEl=&StatusValidasi=2&TipePemilik=0&StatusUpload=2",
  "method": "POST",
  "mode": "cors",
  "credentials": "include"
}).then(response => {
  if (!response.ok) {
    throw new Error('Network response was not ok');
  }
  return response.json();
})
.then(data => {
  console.log('Sukses:', data);
})
.catch(error => {
  console.error('Terjadi kesalahan:', error);
});

```

```js
const DetailDesaEl = document.querySelector("#detaildesa");
for(const desa of DetailDesaEl.children) {
    console.log(desa.children[1].innerText.trim())
}
```

## Download SU El
```js
var arrData = []
var limit = 2000
var offset = 0
var totalData = 0
var idDesa = ''
var namaDesa = ''

const DetailDesaEl = document.querySelector("#detaildesa");
for(const desa of DetailDesaEl.children) {
    idDesa = desa.children[1].innerText.trim();
    namaDesa = desa.children[2].innerText.trim();
	totalData = Number.parseInt(desa.children[3].innerText.replaceAll('.', ''));

	while(totalData > 0) {
		const response = await fetch('https://aplikasi.atrbpn.go.id/dashboard/dataelektronik/SiapElektronik/DataSUEL', {
		  method: 'POST',
		  headers: {
		    'Content-Type': 'application/json',
		  },
		  body: JSON.stringify({
		    desaid: idDesa,
		    limit: limit,
		    offset: offset,
		  })
		});
		
		const dataJson = await response.json();
		arrData.push(...dataJson.data);

		totalData = totalData - limit;
		offset = offset + limit;
	}

	let link = document.createElement('a');
	link.download = `DataSUEl_Kel ${namaDesa}.json`;
	
	let blob = new Blob([JSON.stringify(arrData)], {type: 'application/json'});
	arrData = [];
	offset = 0;
	
	link.href = URL.createObjectURL(blob);
	
	link.click();
	
	URL.revokeObjectURL(link.href);
}
```
# Get All Row
```js


const tableRow = document.querySelectorAll("#listhakplaceholder > tr")
var data = []

for (const row of tableRow) {
    const dh = row.dataset.dh
    const vld = row.dataset.vld
    const tipe = row.dataset.tipe
    const el = row.dataset.el
    const bt = row.dataset.bt
    const nomor = row.children[3].textContent
    const wilayah = row.children[4].textContent
    const berlakuSejak = row.children[5].textContent
    const berlakuSampai = row.children[6].textContent
    
    data.push({
        dh,
        vld,
        tipe,
        el,
        bt,
        nomor,
        wilayah,
        berlakuSejak,
        berlakuSampai
    })
}
```
# Processing
```js
// Buka Validasi
for (let d of data) {    
    await bukaValidasi(d.dh, d.tipe)
}

// Mutakhir Wilayah
try {
	for (let d of data) {    
	    await mutakhirWilayahHak(d.dh, d.tipe, d.el, d.bt)
	}
} catch(err) {
	console.log(err)
}
```

# Parse PersilId by Hak
```js

```