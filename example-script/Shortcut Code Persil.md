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

# Functions
```js
// initial function
var totalValidasi = 0

async function cariWialayahSpasial(pid) {
    try {
        const data = await fetch("https://dokumen.atrbpn.go.id/DokumenPengukuran/CariWilayahSpasialPersil", {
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
  "referrer": "https://dokumen.atrbpn.go.id/DokumenPengukuran/Persil",
  "referrerPolicy": "strict-origin-when-cross-origin",
  "body": "pid="+pid+"&tid=7",
  "method": "POST",
  "mode": "cors",
  "credentials": "include"
});
        const json = await data.json()
        const status = json.Status
        if(!status) return
        return json.Wilayah
    } catch (err) {
        console.log(err)
    }
}

async function detailPersil(pid) {
    try {
        const data = await fetch("https://dokumen.atrbpn.go.id/DokumenPengukuran/DetilPersil", {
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
  "referrer": "https://dokumen.atrbpn.go.id/DokumenPengukuran/Persil",
  "referrerPolicy": "strict-origin-when-cross-origin",
  "body": "pid="+pid,
  "method": "POST",
  "mode": "cors",
  "credentials": "include"
});
        const text = await data.text()
        if(!text) return
        return text
    } catch (err) {
        console.log(err)
    }
}

async function validasiPersil(pid) {
    try {
        const data = await fetch("https://aplikasi.atrbpn.go.id/dokumen/spasial/DataSpasial/ValidasiBidang", {
  "headers": {
    "accept": "*/*",
    "accept-language": "en-GB,en;q=0.9,en-US;q=0.8,id;q=0.7",
    "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
    "sec-ch-ua": "\"Microsoft Edge\";v=\"125\", \"Chromium\";v=\"125\", \"Not.A/Brand\";v=\"24\"",
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": "\"Windows\"",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "x-dtpc": "1$456463887_667h109vUMRAERHHBDMUQCQULRMITWFSJAROALSH-0e0"
  },
  "referrer": "https://aplikasi.atrbpn.go.id/dokumen/spasial/DataSpasial/PetaPendaftaran",
  "referrerPolicy": "strict-origin-when-cross-origin",
  "body": "pid="+pid,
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

async function bukaValidasiPersil(pid) {
    try {
        const data = await fetch("https://aplikasi.atrbpn.go.id/dokumen/tekstual/DokumenPengukuran/BukaValidasiPersil", {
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
  "referrer": "https://dokumen.atrbpn.go.id/DokumenPengukuran/Persil",
  "referrerPolicy": "strict-origin-when-cross-origin",
  "body": "pid="+pid,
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

async function updatePersil(formData) {
    try {
        const data = await fetch("https://dokumen.atrbpn.go.id/DokumenPengukuran/UpdatePersil", {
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
  "referrer": "https://dokumen.atrbpn.go.id/DokumenPengukuran/Persil",
  "referrerPolicy": "strict-origin-when-cross-origin",
  "body": formData,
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
```
# Get All Row
```js
const tableRow = document.querySelectorAll("#listpersilplaceholder > tr")
var data = []
//iterate all data
for (const row of tableRow) {
    const persilId = row.dataset.persil
    const nomor = row.children[0].textContent
    const validasi = row.children[2].children[0] ? "Sudah Validasi" : "Belum Validasi"
    const nib = row.children[3].textContent
    const wilayah = row.children[4].textContent
    const luas = row.children[5].textContent
    const alamat = row.children[6].textContent
    const validSejak = row.children[7].textContent
    const validSampai = row.children[8].textContent
    
    data.push({
	    persilId,
        nomor,
        validasi,
        wilayah,
        luas,
        alamat,
        validSejak,
        validSampai
    })
}
```
# Processing
```js
// Mutakhir Wilayah
try {
	for (let d of data) {    
	    await mutakhirWilayah(d.persilId)
	}
} catch(err) {
	console.log(err)
}

// Mutakhir Wilayah New 6062024 Tanpa Buka
try {
	for (let d of data) {
		const detail = await detailPersil(d)
		const wilayah = await cariWialayahSpasial(d)
		const div = document.createElement("div")
		div.innerHTML = detail
		const form = div.querySelector("#frmDetilPersil")
		const formData = new FormData(form)
		const dataParam = new URLSearchParams(formData)
		dataParam.set('NamaWilayahSpasial', wilayah.nama)
		dataParam.set('WilayahidSpa', wilayah.wilayahid)
		
	    await updatePersil(dataParam)
	}
} catch(err) {
	console.log(err)
}

// Validasi Persil
try {
	for (let d of data) {    
	    await validasiPersil(d.persilId)
	}
} catch(err) {
	console.log(err)
}

//buka validasi
try {
	for (let d of data) {    
	    await bukaValidasiPersil(d.persilId)
	}
} catch(err) {
	console.log(err)
}
```
