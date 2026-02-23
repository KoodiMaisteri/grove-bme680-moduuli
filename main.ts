/**
 * BME680 Ympäristöanturin laajennus micro:bitille
 */
//% weight=100 color=#33A5FF icon="\uf0c2" block="BME680"
namespace BME680 {
    let CURRENT_ADDR = 118;
    let sensorFound = false;

    // Kalibrointimuuttujat
    let par_t1 = 0, par_t2 = 0, par_t3 = 0;
    let par_p1 = 0, par_p2 = 0, par_p3 = 0, par_p4 = 0, par_p5 = 0;
    let par_p6 = 0, par_p7 = 0, par_p8 = 0, par_p9 = 0, par_p10 = 0;
    let par_h1 = 0, par_h2 = 0, par_h3 = 0, par_h4 = 0, par_h5 = 0;
    let par_h6 = 0, par_h7 = 0;

    // Lasketut tulokset
    let t_fine = 0;
    let lampotila_C = 0;
    let ilmanpaine_hPa = 0;
    let ilmankosteus_pros = 0;

    function writeReg(reg: number, val: number) {
        let buf = pins.createBuffer(2);
        buf.setNumber(NumberFormat.UInt8LE, 0, reg);
        buf.setNumber(NumberFormat.UInt8LE, 1, val);
        pins.i2cWriteBuffer(CURRENT_ADDR, buf);
    }

    function readRegUInt8(addr: number, reg: number): number {
        pins.i2cWriteNumber(addr, reg, NumberFormat.UInt8LE, false);
        return pins.i2cReadNumber(addr, NumberFormat.UInt8LE, false);
    }

    /**
     * Alustaa BME680-anturin. Tämä tulee suorittaa ohjelman alussa.
     */
    //% block="alusta BME680"
    //% weight=100
    export function initBME680(): void {
        CURRENT_ADDR = 118; // Oletusosoite 0x76
        let chipID = readRegUInt8(118, 208);

        if (chipID == 97) {
            CURRENT_ADDR = 118;
            sensorFound = true;
        } else {
            chipID = readRegUInt8(119, 208); // Kokeillaan osoitetta 0x77
            if (chipID == 97) {
                CURRENT_ADDR = 119;
                sensorFound = true;
            } else {
                sensorFound = false;
                return;
            }
        }

        // Resetoidaan anturi
        writeReg(224, 182);
        basic.pause(300);

        // Luetaan kalibrointikertoimet
        pins.i2cWriteNumber(CURRENT_ADDR, 137, NumberFormat.UInt8LE, false);
        let buf1 = pins.i2cReadBuffer(CURRENT_ADDR, 25);

        pins.i2cWriteNumber(CURRENT_ADDR, 225, NumberFormat.UInt8LE, false);
        let buf2 = pins.i2cReadBuffer(CURRENT_ADDR, 16);

        par_t1 = buf2.getNumber(NumberFormat.UInt16LE, 8);
        par_t2 = buf1.getNumber(NumberFormat.Int16LE, 1);
        par_t3 = buf1.getNumber(NumberFormat.Int8LE, 3);

        par_p1 = buf1.getNumber(NumberFormat.UInt16LE, 5);
        par_p2 = buf1.getNumber(NumberFormat.Int16LE, 7);
        par_p3 = buf1.getNumber(NumberFormat.Int8LE, 9);
        par_p4 = buf1.getNumber(NumberFormat.Int16LE, 11);
        par_p5 = buf1.getNumber(NumberFormat.Int16LE, 13);
        par_p6 = buf1.getNumber(NumberFormat.Int8LE, 16);
        par_p7 = buf1.getNumber(NumberFormat.Int8LE, 15);
        par_p8 = buf1.getNumber(NumberFormat.Int16LE, 19);
        par_p9 = buf1.getNumber(NumberFormat.Int16LE, 21);
        par_p10 = buf1.getNumber(NumberFormat.UInt8LE, 23);

        let h1_lsb = buf2.getNumber(NumberFormat.UInt8LE, 1);
        let h1_msb = buf2.getNumber(NumberFormat.UInt8LE, 2);
        par_h1 = (h1_msb << 4) | (h1_lsb & 0x0F);

        let h2_msb = buf2.getNumber(NumberFormat.UInt8LE, 0);
        let h2_lsb = buf2.getNumber(NumberFormat.UInt8LE, 1);
        par_h2 = (h2_msb << 4) | (h2_lsb >> 4);

        par_h3 = buf2.getNumber(NumberFormat.Int8LE, 3);
        par_h4 = buf2.getNumber(NumberFormat.Int8LE, 4);
        par_h5 = buf2.getNumber(NumberFormat.Int8LE, 5);
        par_h6 = buf2.getNumber(NumberFormat.UInt8LE, 6);
        par_h7 = buf2.getNumber(NumberFormat.Int8LE, 7);
    }

    /**
     * Mittaa ja päivittää anturin uudet arvot (lämpötila, paine, kosteus)
     */
    //% block="lue BME680"
    //% weight=90
    export function readBME680Values(): void {
        if (!sensorFound) return;

        writeReg(114, 1); // Humidity oversampling x1
        writeReg(116, 85); // Temp x2, Press x16, Mode FORCED
        writeReg(117, 0); // Filter off
        basic.pause(100);

        pins.i2cWriteNumber(CURRENT_ADDR, 31, NumberFormat.UInt8LE, false);
        let data = pins.i2cReadBuffer(CURRENT_ADDR, 8);

        let raw_p = (data[0] << 12) | (data[1] << 4) | (data[2] >> 4);
        let raw_t = (data[3] << 12) | (data[4] << 4) | (data[5] >> 4);
        let raw_h = (data[6] << 8) | data[7];

        // LÄMPÖTILA
        let var1 = (raw_t / 16384 - par_t1 / 1024) * par_t2;
        let var2 = (raw_t / 131072 - par_t1 / 8192) * (raw_t / 131072 - par_t1 / 8192) * (par_t3 * 16);
        t_fine = var1 + var2;
        lampotila_C = t_fine / 5120;

        // ILMANPAINE
        var1 = t_fine / 2 - 64000;
        var2 = var1 * var1 * (par_p6 / 131072);
        var2 = var2 + var1 * par_p5 * 2;
        var2 = var2 / 4 + par_p4 * 65536;
        var1 = (par_p3 * var1 * var1 / 16384 + par_p2 * var1) / 524288;
        var1 = (1 + var1 / 32768) * par_p1;

        if (var1 != 0) {
            let p = 1048576 - raw_p;
            p = (p - var2 / 4096) * 6250 / var1;
            var1 = par_p9 * p * p / 2147483648;
            var2 = p * (par_p8 / 32768);
            let p3 = p / 256 * (p / 256) * (p / 256) * par_p10 / 131072;
            p = p + (var1 + var2 + p3 + par_p7 * 128) / 16;
            ilmanpaine_hPa = p / 100;
        } else {
            ilmanpaine_hPa = 0;
        }

        // ILMANKOSTEUS
        let temp_comp = t_fine / 5120;
        var1 = raw_h - (par_h1 * 16 + par_h3 / 2 * temp_comp);
        var2 = var1 * (par_h2 / 262144 * (1 + par_h4 / 16384 * temp_comp + par_h5 / 1048576 * temp_comp * temp_comp));
        let var3 = par_h6 / 16384;
        let var4 = par_h7 / 2097152;
        let hum = var2 + var2 * var2 * var3 * var2 * var4;

        if (hum > 100) hum = 100;
        if (hum < 0) hum = 0;
        ilmankosteus_pros = hum;
    }

    /**
     * Palauttaa viimeksi mitatun lämpötilan yhden desimaalin tarkkuudella (°C)
     */
    //% block="lämpötila"
    //% weight=80
    export function getTemperature(): number {
        return Math.round(lampotila_C * 10) / 10;
    }

    /**
     * Palauttaa viimeksi mitatun ilmanpaineen yhden desimaalin tarkkuudella (hPa)
     */
    //% block="ilmanpaine (hPa)"
    //% weight=70
    export function getPressure(): number {
        return Math.round(ilmanpaine_hPa * 10) / 10;
    }

    /**
     * Palauttaa viimeksi mitatun ilmankosteuden kokonaislukuna (%)
     */
    //% block="ilmankosteus"
    //% weight=60
    export function getHumidity(): number {
        return Math.round(ilmankosteus_pros);
    }

    /**
     * Kertoo, onko anturiin saatu yhteys
     */
    //% block="anturi yhdistetty"
    //% weight=50
    /*
    export function isSensorFound(): boolean {
        return sensorFound;
    }
    */
}