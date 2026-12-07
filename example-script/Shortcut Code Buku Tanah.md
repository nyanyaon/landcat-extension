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
```js
var totalValidasi = 0
async function bukaValidasi(dh, tipe) {
    try {
        const data = await fetch("https://dokumen.atrbpn.go.id/DokumenHak/BukaValidasiDokumenHak", {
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
  "referrer": "https://dokumen.atrbpn.go.id/DokumenHak/HakAtasTanah",
  "referrerPolicy": "strict-origin-when-cross-origin",
  "body": "dh="+dh+"&tp="+tipe,
  "method": "POST",
  "mode": "cors",
  "credentials": "include"
});

        const json = await data.json()
        const status = json.Status
        console.log(status)
        if (status) totalValidasi++
    } catch (err) {
        console.log(err)
    }
}


async function mutakhirWilayah(pid) {
    try {
        const data = await fetch("https://dokumen.atrbpn.go.id/DokumenHak/MutahirkanWilayahSpaPersil", {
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
  "referrer": "https://dokumen.atrbpn.go.id/DokumenHak/HakAtasTanah",
  "referrerPolicy": "strict-origin-when-cross-origin",
  "body": "pid="+pid+"&tid=7",
  "method": "POST",
  "mode": "cors",
  "credentials": "include"
});

        const json = await data.json()
        const status = json.Status
        console.log(status)
        if (status) totalValidasi++
    } catch (err) {
        console.log(err)
    }
}

async function mutakhirWilayahHak(dh, tipe, el, bt) {
	const detail = await fetch("https://dokumen.atrbpn.go.id/DokumenHak/DetilDokumenHak", {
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
	  "referrer": "https://dokumen.atrbpn.go.id/DokumenHak/HakAtasTanah",
	  "referrerPolicy": "strict-origin-when-cross-origin",
	  "body": "dh="+dh+"&tipe="+tipe+"&el="+el+"&bt="+bt,
	  "method": "POST",
	  "mode": "cors",
	  "credentials": "include"
	});
	
	const detailText = await detail.text()
	const divEl = document.createElement("div")
	divEl.innerHTML = detailText
	const persilTRow = divEl.querySelector("#tblPersilBT > tbody > tr")
	if(!persilTRow) {
		console.log(false)
		return
	}
	const persilId = persilTRow.dataset.pid
	await mutakhirWilayah(persilId)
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
    const nomor = row.children[3].textContent
    const wilayah = row.children[4].textContent
    const berlakuSejak = row.children[5].textContent
    const berlakuSampai = row.children[6].textContent
    
    data.push({
        dh,
        vld,
        tipe,
        el,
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

# Download data
```js
let link = document.createElement('a');
link.download = 'angke.json';

let blob = new Blob([JSON.stringify(data)], {type: 'application/json'});

link.href = URL.createObjectURL(blob);

link.click();

URL.revokeObjectURL(link.href);
```

