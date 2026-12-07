[Manajemen Dokumen (atrbpn.go.id)](https://dokumen.atrbpn.go.id/DokumenPengukuran/SuratUkur)

# Elements
```css
#listsuplaceholder > tr
```
# Scroll to bottom until in finished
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

```js
while (!hasReachedEndOfInfiniteScroll && !inCallback) {
    console.log("scroolling")
    console.log(hasReachedEndOfInfiniteScroll)
    console.log(inCallback)
    window.scrollTo(0, document.body.scrollHeight)
}
```
# Function 
```js
var totalValidasi = 0
async function validasi(du, su) {
    try {
        const data = await fetch("https://dokumen.atrbpn.go.id/DokumenPengukuran/ValidasiSuratUkur", {
            "headers": {
                "accept": "*/*",
                "accept-language": "en-GB,en;q=0.9,en-US;q=0.8,id;q=0.7",
                "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
                "sec-ch-ua": "\"Microsoft Edge\";v=\"125\", \"Chromium\";v=\"125\", \"Not.A/Brand\";v=\"24\"",
                "sec-ch-ua-mobile": "?0",
                "sec-ch-ua-platform": "\"Windows\"",
                "sec-fetch-dest": "empty",
                "sec-fetch-mode": "cors",
                "sec-fetch-site": "same-origin"
            },
            "referrer": "https://dokumen.atrbpn.go.id/DokumenPengukuran/SuratUkur",
            "referrerPolicy": "strict-origin-when-cross-origin",
            "body": "duid=" + du + "&suid=" + su,
            "method": "POST",
            "mode": "cors",
            "credentials": "include"
        })

        const status = await data.status
        console.log(status)
        if (status === 200) totalValidasi++
    } catch (err) {
        console.log(err)
    }
}

async function bukaValidasi(suid) {
	try {		
	const data = await fetch("https://aplikasi.atrbpn.go.id/dokumen/tekstual/DokumenPengukuran/BukaValidasiSuratUkur", {
  "headers": {
    "accept": "*/*",
    "accept-language": "en-GB,en;q=0.9,en-US;q=0.8,id;q=0.7",
    "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
    "sec-ch-ua": "\"Not A(Brand\";v=\"8\", \"Chromium\";v=\"132\", \"Microsoft Edge\";v=\"132\"",
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": "\"Windows\"",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin"
  },
  "referrer": "https://aplikasi.atrbpn.go.id/dokumen/tekstual/DokumenPengukuran/SuratUkur",
  "referrerPolicy": "strict-origin-when-cross-origin",
  "body": "suid="+suid,
  "method": "POST",
  "mode": "cors",
  "credentials": "include"
});
		const status = await data.status
        console.log(status)
        if (status === 200) totalValidasi++
	} catch(err) {
		console.log(err)
	}
}
```
# Get All Data
```js
const tableRow = document.querySelectorAll("#listsuplaceholder > tr")
var data = []

  

for (const row of tableRow) {
    const du = row.dataset.du
    const su = row.dataset.su
    const tipe = row.dataset.tipe
    const nomor = row.children[3].textContent
    const wilayah = row.children[4].textContent
    const berlakuSejak = row.children[5].textContent
    const berlakuSampai = row.children[6].textContent
	const tipeValidasi = row.children[2].childElementCount
  

    data.push({
        du,
        su,
        tipe,
        tipeValidasi,
        nomor,
        wilayah,
        berlakuSejak,
        berlakuSampai
    })
}
```
# processing
```js
//Tool Validasi
for (let d of data) {
    const [no, tahun] = d.nomor.split("/")
    if (no.length < 2) continue
    if (no === "00000") continue
    if (tahun.length !== 4) continue
    
    await validasi(d.du, d.su)
    data = data.filter(_d => _d.du !== d.du)
}

//Tool Buka Validasi
for (let d of data) {
    const [no, tahun] = d.nomor.split("/")
    if (no.length < 2) continue
    if (no === "00000") continue
    if (tahun.length !== 4) continue
    
    await bukaValidasi(d.du)
    data = data.filter(_d => _d.du !== d.du)
}
```

# Download data
```js
let link = document.createElement('a');
link.download = 'su_kec_tambora.json';

let blob = new Blob([JSON.stringify(data)], {type: 'application/json'});

link.href = URL.createObjectURL(blob);

link.click();

URL.revokeObjectURL(link.href);
```

